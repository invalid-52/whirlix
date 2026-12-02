import { useEffect, useMemo, useRef, useState } from 'react'
import { IconSvg } from './Icons.jsx'

/**
 * Global Ctrl/Cmd+K Command Palette for quick workspace navigation, mode switching,
 * theme selection, and keyboard-accessible studio actions.
 */
export function CommandPalette({ open, onClose, commands }) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef(null)
  const prevFocusRef = useRef(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        (cmd.group && cmd.group.toLowerCase().includes(q)) ||
        (cmd.keywords && cmd.keywords.toLowerCase().includes(q)),
    )
  }, [commands, query])

  useEffect(() => {
    if (!open) return undefined
    prevFocusRef.current = document.activeElement
    setQuery('')
    setActiveIndex(0)
    const t = setTimeout(() => inputRef.current?.focus(), 10)
    return () => {
      clearTimeout(t)
      if (prevFocusRef.current && typeof prevFocusRef.current.focus === 'function') {
        prevFocusRef.current.focus()
      }
    }
  }, [open])

  useEffect(() => {
    if (activeIndex >= filtered.length) {
      setActiveIndex(0)
    }
  }, [filtered.length, activeIndex])

  if (!open) return null

  const runSelected = (cmd) => {
    if (!cmd) return
    onClose()
    cmd.action()
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="modal-card modal-md command-palette-card"
        role="dialog"
        aria-modal="true"
        aria-label="Global Command Palette"
      >
        <div className="command-search-row">
          <IconSvg name="command" size={16} />
          <input
            ref={inputRef}
            type="text"
            className="command-search-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActiveIndex((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActiveIndex((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                runSelected(filtered[activeIndex])
              }
            }}
            placeholder="Type a command, workspace, mode, or theme..."
            aria-label="Search commands"
          />
          <kbd className="cmd-kbd">Esc</kbd>
        </div>

        <div className="command-results-list" role="listbox" aria-label="Command matches">
          {filtered.length === 0 ? (
            <div className="empty-state-box">
              <p className="empty-state-copy">No matching commands.</p>
            </div>
          ) : (
            filtered.map((cmd, idx) => (
              <button
                key={cmd.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`command-row${idx === activeIndex ? ' is-highlighted' : ''}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => runSelected(cmd)}
              >
                <span className="command-row-main">
                  <span className="command-group-pill">{cmd.group}</span>
                  <span className="command-label">{cmd.label}</span>
                </span>
                {cmd.shortcut && <kbd className="cmd-kbd">{cmd.shortcut}</kbd>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
