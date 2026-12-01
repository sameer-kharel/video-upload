"use client";

import { Check, Copy, Link2, Loader2, LogOut, RefreshCw, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Avatar } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatRelativeTime } from "@/lib/format";
import { readError } from "@/lib/transfer";

type Member = { id: string; name: string; username: string; role: "owner" | "member"; joinedAt: string };

function Section({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description?: string;
  icon?: typeof UserPlus;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border bg-card p-5 shadow-xs sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold">
        {Icon ? (
          <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
        {title}
      </h2>
      {description ? <p className="mt-1 text-sm text-pretty text-muted-foreground">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

async function send(url: string, method: string, body?: unknown): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) return { ok: false, error: await readError(response) };
  return { ok: true, data: await response.json() };
}

export function MembersManager({
  workspace,
  role,
  currentUserId,
  members,
  inviteUrl,
  justCreated,
}: {
  workspace: { id: string; name: string };
  role: "owner" | "member";
  currentUserId: string;
  members: Member[];
  inviteUrl: string | null;
  justCreated: boolean;
}) {
  const router = useRouter();
  const isOwner = role === "owner";
  const [identifier, setIdentifier] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [copied, setCopied] = useState(false);
  const [name, setName] = useState(workspace.name);
  const [renaming, setRenaming] = useState(false);
  const [busyMember, setBusyMember] = useState<string | null>(null);

  async function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identifier.trim()) {
      setAddError("Enter a username or an email address.");
      return;
    }
    setAdding(true);
    const result = await send(`/api/workspaces/${workspace.id}/members`, "POST", { identifier });
    setAdding(false);
    if (!result.ok) {
      setAddError(result.error);
      return;
    }
    const added = result.data as { name: string; username: string };
    setIdentifier("");
    toast.success(`Added ${added.name} (@${added.username}).`);
    router.refresh();
  }

  async function removePerson(member: Member) {
    const leaving = member.id === currentUserId;
    const question = leaving
      ? `Leave ${workspace.name}? You won't see its files any more.`
      : `Remove ${member.name} from ${workspace.name}? They won't see its files any more.`;
    if (!window.confirm(question)) return;
    setBusyMember(member.id);
    const result = await send(`/api/workspaces/${workspace.id}/members/${member.id}`, "DELETE");
    setBusyMember(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (leaving) {
      toast(`You left ${workspace.name}.`);
      router.push("/");
      router.refresh();
    } else {
      toast(`${member.name} was removed.`);
      router.refresh();
    }
  }

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.");
    }
  }

  async function resetInvite() {
    if (!window.confirm("Make a new invite link? The current link will stop working.")) return;
    const result = await send(`/api/workspaces/${workspace.id}/invite`, "POST");
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("New invite link ready. The old one no longer works.");
    router.refresh();
  }

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRenaming(true);
    const result = await send(`/api/workspaces/${workspace.id}`, "PATCH", { name });
    setRenaming(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Workspace renamed.");
    router.refresh();
  }

  return (
    <div className="mt-6 space-y-5">
      {justCreated && isOwner ? (
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm text-pretty">
          <strong className="font-medium">{workspace.name} is ready.</strong> Now add the people you want to share
          with. They&apos;ll see every file uploaded here.
        </div>
      ) : null}

      {isOwner ? (
        <Section
          title="Add people"
          icon={UserPlus}
          description="Add someone who already has an account, by their username or email address."
        >
          <form onSubmit={addPerson} noValidate className="flex flex-col gap-2 sm:flex-row sm:items-start">
            <div className="flex-1">
              <Label htmlFor="member-identifier" className="sr-only">
                Username or email
              </Label>
              <Input
                id="member-identifier"
                placeholder="@username or name@example.com"
                value={identifier}
                autoComplete="off"
                className="h-10"
                aria-invalid={addError ? true : undefined}
                aria-describedby={addError ? "member-identifier-error" : undefined}
                onChange={(event) => {
                  setIdentifier(event.target.value);
                  setAddError(null);
                }}
              />
              {addError ? (
                <p id="member-identifier-error" className="mt-1.5 text-sm text-destructive">
                  {addError}
                </p>
              ) : null}
            </div>
            <Button type="submit" size="lg" className="h-10 px-5" disabled={adding}>
              {adding ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
              Add
            </Button>
          </form>
        </Section>
      ) : null}

      {isOwner && inviteUrl ? (
        <Section
          title="Invite link"
          icon={Link2}
          description="Anyone with this link can join after signing up or logging in. Share it with people who don't have an account yet."
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                readOnly
                value={inviteUrl}
                aria-label="Invite link"
                className="h-10 pl-9 font-mono text-xs"
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
            <Button size="lg" className="h-10 px-5" onClick={copyInvite}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button variant="ghost" size="lg" className="h-10" onClick={resetInvite}>
              <RefreshCw aria-hidden />
              New link
            </Button>
          </div>
        </Section>
      ) : null}

      <Section title={`Members (${members.length})`} description="Everyone here can see, upload and download files.">
        <ul className="divide-y">
          {members.map((member) => {
            const isYou = member.id === currentUserId;
            const canRemove = isOwner && member.role !== "owner";
            return (
              <li key={member.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Avatar name={member.name} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-medium">
                    {member.name}
                    {isYou ? <span className="text-xs font-normal text-muted-foreground">(you)</span> : null}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    @{member.username} · joined {formatRelativeTime(new Date(member.joinedAt))}
                  </p>
                </div>
                {member.role === "owner" ? <Badge variant="secondary">Owner</Badge> : null}
                {canRemove ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyMember === member.id}
                    onClick={() => removePerson(member)}
                  >
                    Remove
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Section>

      {isOwner ? (
        <Section title="Workspace name">
          <form onSubmit={rename} className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Workspace name"
              value={name}
              maxLength={60}
              className="h-10 flex-1"
              onChange={(event) => setName(event.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              size="lg"
              className="h-10 px-5"
              disabled={renaming || !name.trim() || name.trim() === workspace.name}
            >
              {renaming ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </form>
        </Section>
      ) : (
        <div className="flex justify-end">
          <Button
            variant="destructive"
            disabled={busyMember === currentUserId}
            onClick={() => {
              const me = members.find((member) => member.id === currentUserId);
              if (me) void removePerson(me);
            }}
          >
            <LogOut aria-hidden />
            Leave workspace
          </Button>
        </div>
      )}
    </div>
  );
}
