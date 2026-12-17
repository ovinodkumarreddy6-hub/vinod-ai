import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "An unexpected error occurred.",
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Editx ErrorBoundary caught:", error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-[#0b0d11] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#12161f] border border-white/10 rounded-xl p-6 flex flex-col gap-4">
            <h1 className="font-display text-base font-semibold text-slate-100">
              Something went wrong in Editx
            </h1>
            <p className="text-xs text-slate-400 break-words leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="self-start px-4 py-2 rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
