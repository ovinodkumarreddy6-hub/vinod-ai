import { Cloud, Download, Film, LogIn, LogOut, Redo2, Save, Undo2 } from "lucide-react";
import type { User } from "firebase/auth";
import type { AspectRatio } from "../types/editor";
import { formatFullTimecode } from "../utils/formatters";

interface TopNavbarProps {
  projectTitle: string;
  onProjectTitleChange: (title: string) => void;
  aspectRatio: AspectRatio;
  playhead: number;
  totalDuration: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExport: () => void;
  user: User | null;
  authReady: boolean;
  isSavingCloud: boolean;
  saveFeedback: string;
  onOpenProjects: () => void;
  onQuickSave: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function TopNavbar({
  projectTitle,
  onProjectTitleChange,
  aspectRatio,
  playhead,
  totalDuration,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onOpenExport,
  user,
  authReady,
  isSavingCloud,
  saveFeedback,
  onOpenProjects,
  onQuickSave,
  onSignIn,
  onSignOut,
}: TopNavbarProps) {
  return (
    <header className="h-14 shrink-0 bg-[#0d1118]/75 backdrop-blur-md border-b border-white/10 px-5 flex items-center justify-between gap-8">
      {/* Zone 1: Single-element Brand Wordmark */}
      <div className="flex items-center gap-2.5 shrink-0">
        <Film className="w-5 h-5 text-cyan-400 shrink-0" aria-hidden="true" />
        <span className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
          Editx
        </span>
      </div>

      {/* Zone 2: Project controls, timecode, undo/redo & cloud actions */}
      <div className="hidden md:flex items-center gap-3 min-w-0">
        <input
          type="text"
          value={projectTitle}
          onChange={(e) => onProjectTitleChange(e.target.value)}
          aria-label="Project title"
          className="bg-transparent border border-transparent hover:border-white/10 focus:border-cyan-400/60 focus:bg-[#171b24] rounded px-2.5 py-1 text-sm font-medium text-slate-200 focus:outline-none w-44 truncate transition-colors"
        />

        <div className="flex items-center gap-2 text-xs text-slate-400 font-mono-tabular whitespace-nowrap shrink-0">
          <span>{aspectRatio}</span>
          <span aria-hidden="true">·</span>
          <span>{formatFullTimecode(playhead)}</span>
          <span aria-hidden="true">/</span>
          <span className="text-slate-500">{formatFullTimecode(totalDuration)}</span>
        </div>

        <div className="flex items-center gap-1 pl-2 border-l border-white/8">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="p-2 rounded text-slate-300 hover:text-white hover:bg-white/6 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="p-2 rounded text-slate-300 hover:text-white hover:bg-white/6 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 pl-2 border-l border-white/8">
          <button
            type="button"
            onClick={onOpenProjects}
            className="px-2.5 py-1.5 rounded text-xs font-medium text-slate-300 hover:text-white hover:bg-white/6 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Cloud className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
            <span>Projects</span>
          </button>

          {authReady && user ? (
            <>
              <button
                type="button"
                onClick={onQuickSave}
                disabled={isSavingCloud}
                className="px-2.5 py-1.5 rounded text-xs font-medium text-slate-200 hover:bg-white/6 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Save className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                <span>{isSavingCloud ? "Saving..." : saveFeedback || "Save"}</span>
              </button>
              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${user.email ?? "User"} — Sign out`}
                className="px-2.5 py-1.5 rounded text-xs text-slate-400 hover:text-slate-100 hover:bg-white/6 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={!authReady}
              className="px-2.5 py-1.5 rounded text-xs font-medium text-slate-300 hover:text-white hover:bg-white/6 flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 transition-colors"
            >
              <LogIn className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>

      {/* Zone 3: Primary Export CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-2 px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Export / Download</span>
        </button>
      </div>
    </header>
  );
}
