import { useCallback, useEffect, useState } from "react";
import { Cloud, FolderOpen, LogIn, Plus, Trash2, X } from "lucide-react";
import type { User } from "firebase/auth";
import {
  type CloudProjectRecord,
  deleteCloudProject,
  listUserProjects,
  signInWithGoogle,
} from "../firebase";

interface CloudProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  authReady: boolean;
  activeProjectId: string | null;
  onSaveCurrentProject: (asNew?: boolean) => Promise<void>;
  onLoadProject: (project: CloudProjectRecord) => void;
}

export function CloudProjectsModal({
  isOpen,
  onClose,
  user,
  authReady,
  activeProjectId,
  onSaveCurrentProject,
  onLoadProject,
}: CloudProjectsModalProps) {
  const [projects, setProjects] = useState<CloudProjectRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const refreshProjects = useCallback(async () => {
    if (!authReady || !user) return;
    setLoading(true);
    setErrorMsg("");
    try {
      const list = await listUserProjects(user.uid);
      setProjects(list);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to load cloud projects.");
    } finally {
      setLoading(false);
    }
  }, [authReady, user]);

  useEffect(() => {
    if (isOpen && authReady && user) {
      void refreshProjects();
    }
  }, [isOpen, authReady, user, refreshProjects]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-projects-title"
    >
      <div className="w-full max-w-lg bg-[#12161f] border border-white/12 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[82vh]">
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            <h2
              id="cloud-projects-title"
              className="font-display text-sm font-semibold text-slate-100"
            >
              Editx Cloud Projects
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects modal"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/6 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 flex flex-col gap-4">
          {!user ? (
            <div className="bg-[#161a23] border border-white/8 rounded-lg p-6 text-center flex flex-col items-center gap-3">
              <p className="text-xs text-slate-300 leading-relaxed max-w-sm">
                Sign in with Google to save your Editx timelines, color grades, subtitles, and
                scripts to Firebase Cloud Firestore.
              </p>
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg("");
                  try {
                    await signInWithGoogle();
                  } catch (err: unknown) {
                    setErrorMsg(err instanceof Error ? err.message : "Sign-in cancelled.");
                  }
                }}
                className="px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-2 cursor-pointer transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign in with Google</span>
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-slate-400 truncate">
                  Signed in as <span className="text-slate-200 font-medium">{user.email}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={async () => {
                      setBusyAction(true);
                      setErrorMsg("");
                      try {
                        await onSaveCurrentProject(true);
                        await refreshProjects();
                      } catch (err: unknown) {
                        setErrorMsg(err instanceof Error ? err.message : "Save failed.");
                      } finally {
                        setBusyAction(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-1 disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Save Current</span>
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Loading saved projects...
                </div>
              ) : projects.length === 0 ? (
                <div className="bg-[#161a23] border border-white/8 rounded-lg p-6 text-center text-xs text-slate-400">
                  No cloud projects saved yet. Click Save Current to store your active timeline.
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {projects.map((proj) => {
                    const isCurrent = proj.id === activeProjectId;
                    const updatedStr = proj.updatedAt?.toDate
                      ? proj.updatedAt.toDate().toLocaleDateString()
                      : "Saved";
                    return (
                      <div
                        key={proj.id}
                        className={`bg-[#161a23] border rounded-md p-3 flex items-center justify-between gap-3 ${
                          isCurrent ? "border-cyan-400/50" : "border-white/8"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {proj.title}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono-tabular mt-0.5">
                            {proj.aspectRatio} · {proj.clipCount} clips · {updatedStr}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadProject(proj);
                              onClose();
                            }}
                            className="px-2.5 py-1.5 rounded bg-white/8 hover:bg-cyan-400 hover:text-slate-950 text-xs font-medium text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Open</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setBusyAction(true);
                              try {
                                await deleteCloudProject(user.uid, proj.id);
                                await refreshProjects();
                              } catch (err: unknown) {
                                setErrorMsg(err instanceof Error ? err.message : "Delete failed.");
                              } finally {
                                setBusyAction(false);
                              }
                            }}
                            aria-label={`Delete ${proj.title}`}
                            className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {errorMsg && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-md p-2.5">
              {errorMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
