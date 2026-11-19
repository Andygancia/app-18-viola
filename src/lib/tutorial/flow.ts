import { marksDoneOnArrival, type StepId, type TutorialPath } from "./steps";

export type FlowMode = "first" | "replay";

/** The "mark the tutorial done" call: not started, in flight, done, or failed (waiting for "Riprova"). */
export type Completion = "idle" | "pending" | "ok" | "error";

export type FlowState = {
  count: number;
  index: number;
  /** False on first run until the step saved on this device has been applied (after mount). */
  ready: boolean;
  completion: Completion;
};

export type FlowAction =
  | { type: "resume"; index: number }
  | { type: "next" }
  | { type: "back" }
  | { type: "completion"; status: Completion };

export function initialFlow(count: number, mode: FlowMode): FlowState {
  return { count, index: 0, ready: mode === "replay", completion: "idle" };
}

function clamp(state: FlowState, index: number): number {
  return Math.min(Math.max(index, 0), state.count - 1);
}

export function flowReducer(state: FlowState, action: FlowAction): FlowState {
  switch (action.type) {
    case "resume":
      return { ...state, index: clamp(state, action.index), ready: true };
    case "next":
      return { ...state, index: clamp(state, state.index + 1) };
    case "back":
      return { ...state, index: clamp(state, state.index - 1) };
    case "completion":
      return { ...state, completion: action.status };
  }
}

/** On first run the step that marks the tutorial done cannot be left until the call succeeded. */
export function forwardBlocked(path: TutorialPath, mode: FlowMode, id: StepId, completion: Completion): boolean {
  return mode === "first" && marksDoneOnArrival(path, id) && completion !== "ok";
}

/** Whether arriving on `id` should start the completion call now. */
export function needsCompletion(path: TutorialPath, mode: FlowMode, id: StepId, completion: Completion): boolean {
  return mode === "first" && marksDoneOnArrival(path, id) && completion === "idle";
}

/**
 * Profile, rules: saved only on first run, and only before the tutorial is marked done. After that
 * a save would revalidate the page and the first-access gate would replace the flow mid-way.
 */
export function writesAllowed(mode: FlowMode, completion: Completion): boolean {
  return mode === "first" && completion !== "ok";
}
