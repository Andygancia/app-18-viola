"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { MissionCommand } from "@/lib/missions/commands";
import { filterCommands, findCommandQuery, insertCommand, splitHighlights } from "@/lib/missions/command-suggest";

type Field = HTMLInputElement | HTMLTextAreaElement;

type Menu = { start: number; caret: number; items: MissionCommand[]; active: number };

/**
 * Text input / textarea that highlights mission commands in lilac and shows a `/` menu.
 * It stays uncontrolled: the real field keeps `name` and `defaultValue`, so the parent form
 * reads it with FormData and notices edits through bubbling `input` events.
 */
export function CommandField({
  as,
  name,
  defaultValue,
  placeholder,
  required,
  maxLength,
  rows,
  className = "",
}: {
  as: "input" | "textarea";
  name: string;
  defaultValue: string;
  placeholder?: string;
  required?: boolean;
  maxLength?: number;
  rows?: number;
  className?: string;
}) {
  const fieldRef = useRef<Field>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(defaultValue);
  const [menu, setMenu] = useState<Menu | null>(null);
  // Start of the `/query` the host closed with Esc: the menu stays closed while it is still being typed.
  const dismissed = useRef<number | null>(null);
  const listId = useId();

  // A new saved value (after a save) or a form reset changes the field without an input event.
  useEffect(() => {
    const el = fieldRef.current;
    if (el) setText(el.value);
  }, [defaultValue]);

  useEffect(() => {
    const form = fieldRef.current?.form;
    if (!form) return;
    const onReset = () =>
      setTimeout(() => {
        if (fieldRef.current) setText(fieldRef.current.value);
        setMenu(null);
      });
    form.addEventListener("reset", onReset);
    return () => form.removeEventListener("reset", onReset);
  }, []);

  function syncScroll() {
    const el = fieldRef.current;
    const mirror = mirrorRef.current;
    if (!el || !mirror) return;
    mirror.scrollTop = el.scrollTop;
    mirror.scrollLeft = el.scrollLeft;
  }

  function refreshMenu() {
    const el = fieldRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? el.value.length;
    const found = el.selectionEnd === caret ? findCommandQuery(el.value, caret) : null;
    if (!found || found.start === dismissed.current) {
      if (!found) dismissed.current = null;
      setMenu(null);
      return;
    }
    const items = filterCommands(found.query);
    if (items.length === 0) {
      setMenu(null);
      return;
    }
    setMenu((prev) => ({
      start: found.start,
      caret,
      items,
      active: prev && prev.start === found.start ? Math.min(prev.active, items.length - 1) : 0,
    }));
  }

  function choose(command: MissionCommand) {
    const el = fieldRef.current;
    if (!el || !menu) return;
    const next = insertCommand(el.value, menu.start, menu.caret, command.token);
    setMenu(null);
    if (maxLength !== undefined && next.text.length > maxLength) return;
    // The prototype setter skips React's value tracker, so the dispatched input event
    // reaches the form's onChange (dirty tracking) like a typed edit.
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, next.text);
    el.focus();
    el.setSelectionRange(next.caret, next.caret);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    syncScroll();
  }

  // The menu is gone after a pointerdown choice, so on iPhone the synthesized click would land on
  // whatever sits underneath (another field, a checkbox, Salva): drop that one click.
  function swallowNextClick() {
    const swallow = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      stop();
    };
    const stop = () => {
      document.removeEventListener("click", swallow, true);
      clearTimeout(timer);
    };
    document.addEventListener("click", swallow, true);
    const timer = setTimeout(stop, 500);
  }

  function onKeyDown(e: React.KeyboardEvent<Field>) {
    if (!menu || e.nativeEvent.isComposing) return;
    const count = menu.items.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setMenu({ ...menu, active: (menu.active + step + count) % count });
    } else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      choose(menu.items[menu.active]);
    } else if (e.key === "Escape") {
      // Keeps the Nuova missione dialog open: Esc only closes the menu.
      e.preventDefault();
      e.stopPropagation();
      dismissed.current = menu.start;
      setMenu(null);
    }
  }

  const fieldProps = {
    name,
    defaultValue,
    placeholder,
    required,
    maxLength,
    onInput: (e: React.FormEvent<Field>) => {
      setText(e.currentTarget.value);
      refreshMenu();
      syncScroll();
    },
    onSelect: () => {
      refreshMenu();
      syncScroll();
    },
    onClick: refreshMenu,
    onScroll: syncScroll,
    onKeyDown,
    onBlur: () => {
      setMenu(null);
      // Inputs reset their horizontal scroll on blur, and Safari may not fire a scroll event.
      requestAnimationFrame(syncScroll);
    },
    role: "combobox",
    "aria-autocomplete": "list" as const,
    "aria-expanded": menu !== null,
    "aria-controls": listId,
    "aria-activedescendant": menu ? `${listId}-${menu.active}` : undefined,
    // Text drawn by the mirror below; the field keeps caret, selection and placeholder.
    className: `${className} leading-[22px] relative block bg-transparent! text-transparent! caret-vv-text ${
      as === "textarea" ? "[scrollbar-gutter:stable]" : ""
    } placeholder:text-vv-text2 selection:bg-vv-violet/40`,
  };

  // A trailing newline needs a character after it to take up its line in the mirror.
  const shown = as === "textarea" && text.endsWith("\n") ? `${text} ` : text;

  return (
    <div className="relative">
      <div
        ref={mirrorRef}
        aria-hidden
        className={`${className} leading-[22px] pointer-events-none absolute inset-0 overflow-hidden ${
          as === "textarea" ? "whitespace-pre-wrap break-words [scrollbar-gutter:stable]" : "whitespace-pre"
        }`}
      >
        {splitHighlights(shown).map((part, i) =>
          part.command ? (
            <span key={i} className="rounded bg-vv-violet/25 text-vv-lilac">
              {part.text}
            </span>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </div>
      {as === "textarea" ? (
        <textarea
          ref={fieldRef as React.RefObject<HTMLTextAreaElement>}
          rows={rows}
          {...fieldProps}
        />
      ) : (
        <input ref={fieldRef as React.RefObject<HTMLInputElement>} {...fieldProps} />
      )}
      {menu && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 top-full z-20 mt-1 w-full overflow-hidden rounded-xl border border-vv-violet/35 bg-vv-card shadow-[0_16px_48px_rgb(0_0_0/0.6)]"
        >
          {menu.items.map((c, i) => (
            <li
              key={c.token}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === menu.active}
              // Chosen on press so the field never loses focus (desktop click and iPhone tap).
              onPointerDown={(e) => {
                e.preventDefault();
                if (e.button !== 0) return;
                choose(c);
                swallowNextClick();
              }}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setMenu({ ...menu, active: i })}
              className={`cursor-pointer px-3 py-2 text-left ${i === menu.active ? "bg-vv-violet/20" : ""}`}
            >
              <span className="font-mono text-sm text-vv-lilac">{c.token}</span>
              <span className="ml-2 text-sm font-medium text-vv-text">{c.label}</span>
              <span className="block text-xs text-vv-text2">{c.description}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
