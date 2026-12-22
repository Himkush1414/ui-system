// A page of the notch that fails says so, and can be loaded again; the notch and
// its other pages go on. The error goes to our own log (log.rs takes out paths
// and names), with the page it happened on.
import { Component, Fragment, type ReactNode } from "react";
import { ipc } from "../../lib/ipc";
import { Chip, Empty } from "./ui";

export class Safe extends Component<{ name: string; children: ReactNode }, { failed: boolean; turn: number }> {
  state = { failed: false, turn: 0 };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: Error) {
    const where = /at (\w+)/.exec(e.stack ?? "")?.[1] ?? "?";
    void ipc.log(`notch page failed (${this.props.name}, in ${where}): ${e.name}: ${e.message}`.slice(0, 300));
  }
  componentDidUpdate(was: { name: string }) {
    // Another page is a fresh start.
    if (was.name !== this.props.name && this.state.failed) this.again();
  }
  again = () => this.setState((s) => ({ failed: false, turn: s.turn + 1 }));
  render() {
    if (!this.state.failed) return <Fragment key={this.state.turn}>{this.props.children}</Fragment>;
    return (
      <Empty icon="refresh" title="This page stopped working" action={<Chip on onClick={this.again}>Reload this tab</Chip>}>
        Everything else still works.
      </Empty>
    );
  }
}
