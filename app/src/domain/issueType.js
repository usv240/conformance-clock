/*
 * Pick the work type that sample bugs and imported audit rows are created as.
 *
 * Jira returns a project's work types with a hierarchy level: 1 for Epic, 0 for standard types
 * (Bug, Task, Story) and -1 for sub-tasks. Some spaces have no "Bug" type, so we fall back in
 * this order, and never to an Epic or a sub-task, which would put the bugs in the wrong place:
 *   1. a type named "Bug";
 *   2. a type named "Task";
 *   3. any other standard type (hierarchy level 0, not a sub-task).
 * Returns null when the project has none of these, so the caller can say so plainly.
 */
export const pickBugType = (issueTypes = []) => {
  // A standard type is level 0 and not a sub-task. Older responses may lack the level, so a
  // missing level counts as standard unless the type is marked as a sub-task.
  const standard = issueTypes.filter((t) => !t.subtask && (t.hierarchyLevel === undefined || t.hierarchyLevel === 0));
  return (
    standard.find((t) => t.name === 'Bug') ||
    standard.find((t) => t.name === 'Task') ||
    standard[0] ||
    null
  );
};
