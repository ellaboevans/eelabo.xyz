"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import { cancelWithMotion, clearClosing, closeWithMotion, submitWithMotion } from "./dialog-motion";

export interface ShortcutsHandle {
  open: () => void;
}

type KeyRow = { keys: string[][]; action: string };

const keys: KeyRow[] = [
  { keys: [["←"], ["["]], action: "Previous station (in Walk and VR Preview, [ only)" },
  { keys: [["→"], ["]"]], action: "Next station (in Walk and VR Preview, ] only)" },
  { keys: [["1"], ["8"]], action: "Jump to station 1 to 8" },
  { keys: [["Home"]], action: "First station, the foyer" },
  { keys: [["End"]], action: "Last station, the horizon" },
  { keys: [["?"]], action: "Show these shortcuts" },
  { keys: [["Esc"]], action: "Close this dialog or the panel sheet, go back to the Tour, or leave the 3D view" },
];

const walkKeys: KeyRow[] = [
  { keys: [["W"], ["↑"]], action: "Walk forwards" },
  { keys: [["S"], ["↓"]], action: "Walk backwards" },
  { keys: [["A"], ["D"]], action: "Step left or right" },
  { keys: [["←"], ["→"]], action: "Turn (in 30° steps with Reduce Motion)" },
  { keys: [["Shift"]], action: "Hold to walk faster" },
  { keys: [["Page Up"], ["Page Down"]], action: "Look up or down" },
  { keys: [["Esc"]], action: "Give the pointer back, if it's locked for looking" },
];

const previewKeys: KeyRow[] = [
  { keys: [["←"], ["→"]], action: "Look left or right" },
  { keys: [["↑"], ["↓"]], action: "Look up or down" },
  { keys: [["Enter"], ["Space"]], action: "Select what the reticle is on" },
];

function KeyTable({ rows, caption }: { rows: KeyRow[]; caption: string }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <caption className="sr-only">{caption}</caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row.action} className="border-t border-(--hairline)">
            <th scope="row" className="py-2 pr-4 text-left font-normal whitespace-nowrap align-top">
              {row.keys.map((combo, i) => (
                <span key={i}>
                  {i > 0 && <span className="text-(--muted)">{row.action.startsWith("Jump") ? " to " : " or "}</span>}
                  {combo.map((k) => (
                    <kbd key={k} className="lab-kbd">
                      {k}
                    </kbd>
                  ))}
                </span>
              ))}
            </th>
            <td className="py-2 text-(--body) align-top">{row.action}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The keyboard shortcuts, in a modal dialog over the 3D view. Opened from the
 * mode switcher's Shortcuts button, or with ? while the 3D view has focus.
 * Esc or Close returns focus to whatever opened it.
 */
export const ShortcutsDialog = forwardRef<ShortcutsHandle>(function ShortcutsDialog(_, ref) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useImperativeHandle(ref, () => ({
    open: () => {
      const el = dialog.current;
      if (!el || el.open) return;
      opener.current = document.activeElement as HTMLElement | null;
      el.showModal();
    },
  }));

  return (
    <dialog
      ref={dialog}
      className="lab-shortcuts"
      aria-labelledby="lab-shortcuts-title"
      onCancel={cancelWithMotion}
      onClose={() => {
        clearClosing(dialog.current);
        const target = opener.current;
        opener.current = null;
        if (target?.isConnected) target.focus({ preventScroll: true });
      }}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside the card) closes it.
        if (e.target === dialog.current) closeWithMotion(dialog.current);
      }}
    >
      <div className="lab-shortcuts-card">
        <h2 id="lab-shortcuts-title" className="m-0 text-[15px] font-medium">
          Keyboard shortcuts
        </h2>
        <p className="m-0 text-[13px] text-(--body)">
          These keys work while the 3D view has focus: Tab to it after the station panel, or click the model.
        </p>
        <KeyTable rows={keys} caption="Keys for the 3D view" />
        <h3 className="m-0 text-[14px] font-medium">Walk</h3>
        <KeyTable rows={walkKeys} caption="Keys for walking" />
        <h3 className="m-0 text-[14px] font-medium">VR Preview</h3>
        <KeyTable rows={previewKeys} caption="Keys for VR Preview" />
        <div className="flex flex-col gap-1.5 text-[13px] text-(--body)">
          <h3 className="m-0 text-[14px] font-medium">Everywhere</h3>
          <p className="m-0">
            Tab moves through the skip link, the view switcher, the station bar, the station panel, then the 3D view.
          </p>
          <h3 className="m-0 mt-2 text-[14px] font-medium">Pointer and touch</h3>
          <ul className="m-0 pl-5 list-disc flex flex-col gap-1">
            <li>Click or tap a station in the model to go to it (in the Tour).</li>
            <li>In Walk, tap the floor to walk there, and drag to look around.</li>
            <li>In VR Preview, look at a ring, a bay or a panel button to choose it, or click or tap.</li>
            <li>Point at a station to see its name.</li>
            <li>Swipe left or right on the model for the next or previous station.</li>
            <li>Drag the panel’s top edge, or use its arrow buttons, to resize it on phones and upright tablets.</li>
          </ul>
        </div>
        <form method="dialog" className="flex justify-end" onSubmit={submitWithMotion}>
          <button type="submit" className="lab-button">
            Close
          </button>
        </form>
      </div>
    </dialog>
  );
});
