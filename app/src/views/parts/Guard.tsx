import { Component, type ReactNode } from "react";
import { ipc } from "../../lib/ipc";

/** What goes wrong in here stays in here: without this, React takes the whole
 *  page away for one error, and the window stays empty. It says so in the
 *  log, shows `fallback`, and with `again` starts over a moment later (at
 *  most 5 times a minute). A new `reset` is a fresh start too. */
export class Guard extends Component<{ name: string; children: ReactNode; fallback?: ReactNode; again?: boolean; reset?: unknown }, { failed: boolean }> {
  state = { failed: false };
  private tries: number[] = [];
  private timer = 0;
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    const what = e instanceof Error ? `${e.name}: ${e.message}` : typeof e;
    void ipc.log(`${this.props.name} failed: ${what}`.slice(0, 300));
    if (!this.props.again) return;
    const now = Date.now();
    this.tries = [...this.tries.filter((t) => now - t < 60_000), now];
    if (this.tries.length > 5) return void ipc.log(`${this.props.name}: failed 5 times in a minute, left alone`);
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.setState({ failed: false }), 120);
  }
  componentDidUpdate(was: { reset?: unknown }) {
    if (this.state.failed && was.reset !== this.props.reset) this.setState({ failed: false });
  }
  componentWillUnmount() {
    clearTimeout(this.timer);
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
