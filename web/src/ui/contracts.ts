// What more than one component needs to agree on. Everything else lives next to
// the component that owns it.

// R14.8. Five show at a time: delete and stop never appear together, and the
// carry-on entry flips to match what the task already is.
export type TaskAction =
  | 'addStep'
  | 'changeDate'
  | 'changeType'
  | 'makeCarryOn'
  | 'makeRegular'
  | 'delete'
  | 'stop';

// Steps are edited the same way on a row and on the task page.
export interface SubtaskHandlers {
  onToggleSubtask: (subtaskId: string, done: boolean) => void;
  onAddSubtask: (title: string) => void;
}
