"use client";

import { Loader2, Search, UserPlus } from "lucide-react";
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Avatar } from "@/components/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readError } from "@/lib/transfer";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string; username: string; isMember: boolean };

/** Bold the part of `text` that matches what was typed. */
function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-semibold text-foreground">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

/**
 * "Add people" box: type part of a username or name and pick from the people who
 * have an account. A full email address also works.
 */
export function PeoplePicker({
  workspaceId,
  onAdded,
}: {
  workspaceId: string;
  onAdded: (person: { name: string; username: string }) => void;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [searchedFor, setSearchedFor] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef(0);
  // Closing on blur waits a moment (so a click on a suggestion still lands); a quick
  // refocus or keystroke must cancel that pending close, or it would shut the list again.
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  async function search(q: string) {
    const request = ++latest.current;
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}/people?q=${encodeURIComponent(q)}`);
      if (request !== latest.current) return; // someone kept typing; a newer search is on its way
      if (!response.ok) {
        setPeople([]);
        setError(await readError(response));
        return;
      }
      const { people: found } = (await response.json()) as { people: Person[] };
      setPeople(found);
      setSearchedFor(q);
      setActive(found.findIndex((person) => !person.isMember));
    } catch {
      if (request === latest.current) setError("Couldn't search right now. Try again.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }

  function onChange(value: string) {
    clearTimeout(closeTimer.current);
    setQuery(value);
    setError(null);
    clearTimeout(timer.current);
    const q = value.trim().replace(/^@/, "");
    if (!q) {
      latest.current++;
      setPeople([]);
      setSearchedFor("");
      setOpen(false);
      setLoading(false);
      return;
    }
    setOpen(true);
    setLoading(true);
    timer.current = setTimeout(() => void search(q), 180);
  }

  async function add(identifier: string) {
    setAdding(identifier);
    setError(null);
    const response = await fetch(`/api/workspaces/${workspaceId}/members`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier }),
    });
    setAdding(null);
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const added = (await response.json()) as { name: string; username: string };
    latest.current++;
    setQuery("");
    setPeople([]);
    setSearchedFor("");
    setOpen(false);
    onAdded(added);
  }

  function step(direction: 1 | -1) {
    if (people.length === 0) return;
    let next = active;
    for (let i = 0; i < people.length; i++) {
      next = (next + direction + people.length) % people.length;
      if (!people[next].isMember) break;
    }
    setActive(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (!open || people.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "Enter" && active >= 0 && !people[active].isMember) {
      event.preventDefault();
      void add(`@${people[active].username}`);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.trim()) {
      setError("Type a username or an email address.");
      return;
    }
    void add(query.trim());
  }

  const typed = query.trim().replace(/^@/, "");
  const showList = open && typed.length > 0;

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <div className="relative flex-1">
          <Label htmlFor="member-identifier" className="sr-only">
            Username, name or email
          </Label>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="member-identifier"
            role="combobox"
            aria-expanded={showList}
            aria-controls={showList ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "member-identifier-error" : undefined}
            placeholder="Search by username or name"
            value={query}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="h-11 rounded-xl pl-9"
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => {
              clearTimeout(closeTimer.current);
              if (typed) setOpen(true);
            }}
            onBlur={() => {
              closeTimer.current = setTimeout(() => setOpen(false), 150);
            }}
          />

          {showList ? (
            <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border bg-popover text-popover-foreground shadow-xl">
              {people.length === 0 ? (
                <p className="px-4 py-3.5 text-sm text-pretty text-muted-foreground">
                  {loading || searchedFor !== typed ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="size-4 animate-spin" aria-hidden /> Searching…
                    </span>
                  ) : (
                    <>
                      No one found for “{typed}”. If they don&apos;t have an account yet, send them the invite
                      link below.
                    </>
                  )}
                </p>
              ) : (
                <ul id={listId} role="listbox" aria-label="People with an account" className="max-h-72 overflow-y-auto p-1.5">
                  {people.map((person, index) => {
                    const handle = `@${person.username}`;
                    return (
                      <li
                        key={person.id}
                        id={`${listId}-${index}`}
                        role="option"
                        aria-selected={index === active}
                        aria-disabled={person.isMember || undefined}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => !person.isMember && setActive(index)}
                        onClick={() => !person.isMember && void add(handle)}
                        className={cn(
                          "flex items-center gap-3 rounded-xl px-2.5 py-2",
                          person.isMember ? "cursor-default opacity-60" : "cursor-pointer",
                          index === active && !person.isMember && "bg-muted",
                        )}
                      >
                        <Avatar name={person.name} size="md" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            <Highlight text={person.name} query={typed} />
                          </span>
                          <span className="block truncate text-sm text-muted-foreground">
                            @<Highlight text={person.username} query={typed} />
                          </span>
                        </span>
                        {person.isMember ? (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Already in</span>
                        ) : adding === handle ? (
                          <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
                            <UserPlus className="size-3" aria-hidden />
                            Add
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : null}
        </div>
        <Button type="submit" size="lg" className="h-11 rounded-xl px-5" disabled={adding !== null}>
          {adding !== null ? <Loader2 className="animate-spin" aria-hidden /> : <UserPlus aria-hidden />}
          Add
        </Button>
      </div>
      {error ? (
        <p id="member-identifier-error" role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          Start typing to see matching accounts. A full email address works too.
        </p>
      )}
    </form>
  );
}
