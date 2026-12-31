import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

export type SelectOption = {
  value: string;
  label: string;
  sublabel?: string;
  count?: number;
};

export function SearchableSelect({
  label,
  options,
  value,
  onChange,
  placeholder = "Select…",
  allLabel,
  disabled = false,
  required = false,
  loading = false,
  emptyText = "No matching options",
  helperText,
  id,
}: {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  allLabel?: string;
  disabled?: boolean;
  required?: boolean;
  loading?: boolean;
  emptyText?: string;
  helperText?: string;
  id?: string;
}) {
  const autoId = useId();
  const controlId = id || autoId;
  const listboxId = `${controlId}-listbox`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = options.find((opt) => opt.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? options.filter(
          (opt) =>
            opt.label.toLowerCase().includes(q) ||
            (opt.sublabel ?? "").toLowerCase().includes(q),
        )
      : options;
    return allLabel ? [{ value: "", label: allLabel }, ...list] : list;
  }, [options, query, allLabel]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const idTimer = window.setTimeout(() => searchRef.current?.focus(), 10);
    function handleOutside(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => {
      window.clearTimeout(idTimer);
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [open]);

  function selectOption(optValue: string) {
    onChange(optValue);
    setOpen(false);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        if (!disabled) setOpen(true);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) =>
        Math.min(prev + 1, Math.max(0, filtered.length - 1)),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, 0));
    } else if (event.key === "Enter" && filtered[activeIndex]) {
      event.preventDefault();
      selectOption(filtered[activeIndex].value);
    }
  }

  return (
    <div className="searchable-select" ref={rootRef} onKeyDown={handleKeyDown}>
      <button
        id={controlId}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-required={required || undefined}
        disabled={disabled}
        className={`searchable-trigger ${value ? "has-value" : ""} ${open ? "is-open" : ""}`}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <span className="searchable-trigger-text">
          {loading
            ? "Loading…"
            : selected
              ? selected.label
              : allLabel && !value
                ? allLabel
                : placeholder}
        </span>
        {selected?.count !== undefined && !loading && (
          <span className="searchable-count">{selected.count}</span>
        )}
        <span className="searchable-actions">
          {value && !required && !disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${label}`}
              className="searchable-clear"
              onClick={(event) => {
                event.stopPropagation();
                onChange("");
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  event.stopPropagation();
                  onChange("");
                }
              }}
            >
              <X size={13} />
            </span>
          )}
          <ChevronDown
            size={15}
            className="searchable-chevron"
            aria-hidden="true"
          />
        </span>
      </button>
      {helperText && <small className="field-hint">{helperText}</small>}
      {open && (
        <div className="searchable-popover glass">
          <div className="searchable-search">
            <Search size={14} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              placeholder={`Search ${label.toLowerCase()}…`}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              aria-label={`Search ${label}`}
            />
          </div>
          <ul id={listboxId} role="listbox" className="searchable-list">
            {filtered.length === 0 ? (
              <li className="searchable-empty">{emptyText}</li>
            ) : (
              filtered.map((opt, idx) => (
                <li
                  key={opt.value || "__all__"}
                  role="option"
                  aria-selected={opt.value === value}
                  className={`searchable-option ${idx === activeIndex ? "is-active" : ""} ${opt.value === value ? "is-selected" : ""}`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => selectOption(opt.value)}
                >
                  <div className="searchable-option-main">
                    <span>{opt.label}</span>
                    {opt.sublabel && <small>{opt.sublabel}</small>}
                  </div>
                  <div className="searchable-option-meta">
                    {opt.count !== undefined && (
                      <span className="searchable-count">{opt.count}</span>
                    )}
                    {opt.value === value && (
                      <Check size={14} aria-hidden="true" />
                    )}
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
