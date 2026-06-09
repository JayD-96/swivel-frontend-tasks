import {
  Children,
  isValidElement,
  useEffect,
  useState,
  type ComponentPropsWithoutRef,
  type FormEvent,
} from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import type {
  BootstrapResponse,
  CreateEpicInput,
  CreateTaskInput,
  EpicBadge,
  EpicRecord,
  TaskRecord,
  UpdateTaskCriteriaInput,
  UpdateTaskStatusInput,
} from "../shared/types";
import { epicBadgeOptions } from "../shared/types";

type EpicFormState = CreateEpicInput;
type TaskFilter = "all" | "needs-verification" | "not-merged" | "ready";

type TaskFormState = {
  epicId: number | null;
  title: string;
  summary: string;
  acceptanceCriteria: string;
  frontendVerified: boolean;
  mergedToDevelop: boolean;
};

type TaskDirectoryEntry = TaskRecord & {
  epicId: number;
  epicName: string;
  epicBadge: EpicBadge;
  levelId: number;
};

const emptyEpicForm: EpicFormState = {
  name: "",
  owner: "",
  badge: "product",
  summary: "",
};

const emptyCriteriaDraft = "# Acceptance criteria\n\n## Required\n- [ ] Add acceptance criteria here.";

const emptyTaskForm: TaskFormState = {
  epicId: null,
  title: "",
  summary: "",
  acceptanceCriteria: emptyCriteriaDraft,
  frontendVerified: false,
  mergedToDevelop: false,
};

const taskFilterOptions: Array<{
  value: TaskFilter;
  label: string;
}> = [
  { value: "all", label: "All tasks" },
  { value: "needs-verification", label: "Needs FE verification" },
  { value: "not-merged", label: "Not on develop" },
  { value: "ready", label: "Ready on develop" },
];

async function request<T>(input: RequestInfo, init?: RequestInit) {
  const response = await fetch(input, {
    headers: {
      "Content-Type": "application/json",
    },
    ...init,
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(payload?.message ?? "Request failed.");
  }

  return (await response.json()) as T;
}

function getBadgeLabel(badge: EpicBadge) {
  if (badge === "delivery") {
    return "Delivery";
  }

  if (badge === "quality") {
    return "Quality";
  }

  return "Product";
}

function formatStateLabel(value: boolean, positive: string, negative: string) {
  return value ? positive : negative;
}

function formatDateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function normalizeForSearch(value: string) {
  return value.trim().toLowerCase();
}

function flattenEpicTasks(epic: EpicRecord): TaskDirectoryEntry[] {
  return epic.levels
    .flatMap((level) =>
      level.tasks.map((task) => ({
        ...task,
        epicId: epic.id,
        epicName: epic.name,
        epicBadge: epic.badge,
        levelId: level.id,
      }))
    )
    .sort((left, right) => {
      if (left.mergedToDevelop !== right.mergedToDevelop) {
        return Number(left.mergedToDevelop) - Number(right.mergedToDevelop);
      }

      if (left.frontendVerified !== right.frontendVerified) {
        return Number(left.frontendVerified) - Number(right.frontendVerified);
      }

      return left.title.localeCompare(right.title);
    });
}

function flattenAllTasks(epics: EpicRecord[]) {
  return epics.flatMap((epic) => flattenEpicTasks(epic));
}

function matchesTaskFilter(task: TaskDirectoryEntry, filter: TaskFilter) {
  if (filter === "needs-verification") {
    return !task.frontendVerified;
  }

  if (filter === "not-merged") {
    return !task.mergedToDevelop;
  }

  if (filter === "ready") {
    return task.frontendVerified && task.mergedToDevelop;
  }

  return true;
}

function StateChip({
  label,
  complete,
}: {
  label: string;
  complete: boolean;
}) {
  return (
    <span className={`state-chip ${complete ? "done" : "pending"}`}>
      {label}: {complete ? "Yes" : "No"}
    </span>
  );
}

function MarkdownListItem({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<"li">) {
  if (!className?.includes("task-list-item")) {
    return (
      <li className={className} {...props}>
        {children}
      </li>
    );
  }

  const nodes = Children.toArray(children).filter(
    (child) => !(typeof child === "string" && child.trim().length === 0)
  );
  const checkbox =
    nodes.find((child) => isValidElement(child) && child.type === "input") ?? null;
  const content = nodes.filter((child) => !(isValidElement(child) && child.type === "input"));

  return (
    <li className="criteria-task-item" {...props}>
      <span className="criteria-task-checkbox">{checkbox}</span>
      <div className="criteria-task-body">{content}</div>
    </li>
  );
}

export default function App() {
  const [epics, setEpics] = useState<EpicRecord[]>([]);
  const [selectedEpicId, setSelectedEpicId] = useState<number | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [epicQuery, setEpicQuery] = useState("");
  const [taskQuery, setTaskQuery] = useState("");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [epicForm, setEpicForm] = useState<EpicFormState>(emptyEpicForm);
  const [taskForm, setTaskForm] = useState<TaskFormState>(emptyTaskForm);
  const [criteriaDraft, setCriteriaDraft] = useState(emptyCriteriaDraft);

  async function fetchBootstrap(preferred?: {
    epicId?: number | null;
    taskId?: number | null;
  }) {
    const bootstrap = await request<BootstrapResponse>("/api/bootstrap");
    setEpics(bootstrap.epics);

    const nextEpic =
      bootstrap.epics.find((epic) => epic.id === preferred?.epicId) ??
      bootstrap.epics.find((epic) => epic.id === selectedEpicId) ??
      bootstrap.epics[0] ??
      null;
    const nextTasks = nextEpic ? flattenEpicTasks(nextEpic) : [];
    const nextTask =
      nextTasks.find((task) => task.id === preferred?.taskId) ??
      nextTasks.find((task) => task.id === selectedTaskId) ??
      nextTasks[0] ??
      null;

    setSelectedEpicId(nextEpic?.id ?? null);
    setSelectedTaskId(nextTask?.id ?? null);
  }

  async function runMutation(label: string, work: () => Promise<void>) {
    setBusyLabel(label);
    setErrorMessage(null);

    try {
      await work();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Something went wrong.");
    } finally {
      setBusyLabel(null);
    }
  }

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        await fetchBootstrap();
      } catch (error) {
        if (active) {
          setErrorMessage(error instanceof Error ? error.message : "Unable to load data.");
        }
      } finally {
        if (active) {
          setInitialLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const allTasks = flattenAllTasks(epics);
  const totalTasks = allTasks.length;
  const mergedTasks = allTasks.filter((task) => task.mergedToDevelop).length;
  const verifiedTasks = allTasks.filter((task) => task.frontendVerified).length;

  const visibleEpics = epics.filter((epic) => {
    const query = normalizeForSearch(epicQuery);
    if (!query) {
      return true;
    }

    return normalizeForSearch([epic.name, epic.owner, epic.summary].join(" ")).includes(query);
  });

  const selectedEpic =
    visibleEpics.find((epic) => epic.id === selectedEpicId) ??
    epics.find((epic) => epic.id === selectedEpicId) ??
    visibleEpics[0] ??
    epics[0] ??
    null;
  const selectedEpicTasks = selectedEpic ? flattenEpicTasks(selectedEpic) : [];
  const selectedTask =
    selectedEpicTasks.find((task) => task.id === selectedTaskId) ??
    selectedEpicTasks[0] ??
    null;

  const visibleTasks = selectedEpicTasks.filter((task) => {
    const query = normalizeForSearch(taskQuery);
    const inFilter = matchesTaskFilter(task, taskFilter);

    if (!inFilter) {
      return false;
    }

    if (!query) {
      return true;
    }

    return normalizeForSearch([task.title, task.summary, task.acceptanceCriteria].join(" ")).includes(
      query
    );
  });

  useEffect(() => {
    if (selectedTask) {
      setCriteriaDraft(selectedTask.acceptanceCriteria);
      return;
    }

    setCriteriaDraft(emptyCriteriaDraft);
  }, [selectedTask?.id, selectedTask?.acceptanceCriteria]);

  useEffect(() => {
    if (!selectedEpic) {
      setSelectedEpicId(null);
      setSelectedTaskId(null);
      return;
    }

    if (selectedEpic.id !== selectedEpicId) {
      setSelectedEpicId(selectedEpic.id);
      return;
    }

    if (selectedTaskId && selectedEpicTasks.some((task) => task.id === selectedTaskId)) {
      return;
    }

    setSelectedTaskId(selectedEpicTasks[0]?.id ?? null);
  }, [selectedEpic, selectedEpicId, selectedEpicTasks, selectedTaskId]);

  useEffect(() => {
    setTaskForm((current) => ({
      ...current,
      epicId: selectedEpic?.id ?? current.epicId,
    }));
  }, [selectedEpic]);

  function selectEpic(epic: EpicRecord) {
    setSelectedEpicId(epic.id);
    setSelectedTaskId(flattenEpicTasks(epic)[0]?.id ?? null);
  }

  function selectTask(task: TaskDirectoryEntry) {
    setSelectedEpicId(task.epicId);
    setSelectedTaskId(task.id);
  }

  async function handleCreateEpic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    await runMutation("Creating epic", async () => {
      const createdEpic = await request<EpicRecord>("/api/epics", {
        method: "POST",
        body: JSON.stringify(epicForm),
      });

      setEpicForm(emptyEpicForm);
      await fetchBootstrap({ epicId: createdEpic.id });
    });
  }

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!taskForm.epicId) {
      setErrorMessage("Choose an epic before creating a task.");
      return;
    }

    const targetEpic = epics.find((epic) => epic.id === taskForm.epicId) ?? null;
    const defaultLevelId = targetEpic?.levels[0]?.id ?? null;

    if (!defaultLevelId) {
      setErrorMessage("This epic is missing its internal task bucket. Recreate the epic or add levels in the database.");
      return;
    }

    await runMutation("Creating task", async () => {
      const payload: CreateTaskInput = {
        epicId: taskForm.epicId,
        levelId: defaultLevelId,
        title: taskForm.title,
        summary: taskForm.summary,
        acceptanceCriteria: taskForm.acceptanceCriteria,
        frontendVerified: taskForm.frontendVerified,
        mergedToDevelop: taskForm.mergedToDevelop,
      };

      const createdTask = await request<TaskRecord>("/api/tasks", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setTaskForm({
        epicId: taskForm.epicId,
        title: "",
        summary: "",
        acceptanceCriteria: emptyCriteriaDraft,
        frontendVerified: false,
        mergedToDevelop: false,
      });

      await fetchBootstrap({
        epicId: taskForm.epicId,
        taskId: createdTask.id,
      });
    });
  }

  async function handleSaveCriteria(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedTask) {
      setErrorMessage("Choose a task before saving acceptance criteria.");
      return;
    }

    await runMutation("Saving criteria", async () => {
      await request<TaskRecord>(`/api/tasks/${selectedTask.id}/criteria`, {
        method: "PUT",
        body: JSON.stringify({
          acceptanceCriteria: criteriaDraft,
        } satisfies UpdateTaskCriteriaInput),
      });

      await fetchBootstrap({
        epicId: selectedEpicId,
        taskId: selectedTask.id,
      });
    });
  }

  async function handleStatusChange(nextStatus: UpdateTaskStatusInput) {
    if (!selectedTask) {
      setErrorMessage("Choose a task before updating status.");
      return;
    }

    await runMutation("Updating task state", async () => {
      await request<TaskRecord>(`/api/tasks/${selectedTask.id}/status`, {
        method: "PUT",
        body: JSON.stringify(nextStatus),
      });

      await fetchBootstrap({
        epicId: selectedEpicId,
        taskId: selectedTask.id,
      });
    });
  }

  if (initialLoading) {
    return (
      <main className="loading-screen">
        <div className="loading-card">
          <span className="eyebrow">Swivel Gaming</span>
          <h1>Loading acceptance criteria</h1>
          <p>Preparing epics, tasks, and verification states.</p>
        </div>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-card">
          <span className="eyebrow">Swivel Gaming</span>
          <h1>Acceptance criteria</h1>
          <p>
            A task directory for frontend acceptance criteria, manual FE verification, and develop
            merge status.
          </p>
        </div>

        <div className="stat-grid">
          <div className="stat-card">
            <strong>{epics.length}</strong>
            <span>Epics</span>
          </div>
          <div className="stat-card">
            <strong>{totalTasks}</strong>
            <span>Tasks</span>
          </div>
          <div className="stat-card">
            <strong>{verifiedTasks}</strong>
            <span>FE verified</span>
          </div>
          <div className="stat-card">
            <strong>{mergedTasks}</strong>
            <span>On develop</span>
          </div>
        </div>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Browse</p>
              <h2>Epic directory</h2>
            </div>
            <span className="panel-meta">{visibleEpics.length} visible</span>
          </div>

          <label className="search-field">
            <span>Search epics</span>
            <input
              value={epicQuery}
              onChange={(event) => setEpicQuery(event.target.value)}
              placeholder="Search by epic, owner, or summary"
            />
          </label>

          <div className="epic-list">
            {visibleEpics.length ? (
              visibleEpics.map((epic) => {
                const epicTasks = flattenEpicTasks(epic);
                return (
                  <button
                    key={epic.id}
                    type="button"
                    className={`list-card ${selectedEpic?.id === epic.id ? "active" : ""}`}
                    onClick={() => selectEpic(epic)}
                  >
                    <div className="row-between">
                      <h3>{epic.name}</h3>
                      <span className={`badge ${epic.badge}`}>{getBadgeLabel(epic.badge)}</span>
                    </div>
                    <p>{epic.summary}</p>
                    <div className="meta-row">
                      <span>{epic.owner}</span>
                      <span>{epicTasks.length} tasks</span>
                      <span>{epicTasks.filter((task) => !task.mergedToDevelop).length} pending</span>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="empty-state">
                {epics.length
                  ? "No epics match the current search."
                  : "No epics yet. Create one to start organizing tasks."}
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Create</p>
              <h2>New epic</h2>
            </div>
          </div>

          <form className="form-stack" onSubmit={handleCreateEpic}>
            <label className="field">
              <span>Epic name</span>
              <input
                value={epicForm.name}
                onChange={(event) =>
                  setEpicForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Swivel Gaming wallet prompts"
              />
            </label>

            <label className="field">
              <span>Owner</span>
              <input
                value={epicForm.owner}
                onChange={(event) =>
                  setEpicForm((current) => ({ ...current, owner: event.target.value }))
                }
                placeholder="Frontend squad"
              />
            </label>

            <label className="field">
              <span>Badge</span>
              <select
                value={epicForm.badge}
                onChange={(event) =>
                  setEpicForm((current) => ({
                    ...current,
                    badge: event.target.value as EpicBadge,
                  }))
                }
              >
                {epicBadgeOptions.map((badge) => (
                  <option key={badge} value={badge}>
                    {getBadgeLabel(badge)}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Summary</span>
              <textarea
                value={epicForm.summary}
                onChange={(event) =>
                  setEpicForm((current) => ({ ...current, summary: event.target.value }))
                }
                placeholder="What this epic changes and why the frontend team should keep its acceptance criteria here."
              />
            </label>

            <button className="primary-button" type="submit" disabled={Boolean(busyLabel)}>
              Create epic
            </button>
          </form>
        </section>
      </aside>

      <main className="main">
        <section className="overview-card">
          <div className="overview-copy">
            <span className={`badge ${selectedEpic?.badge ?? "product"}`}>
              {selectedEpic ? getBadgeLabel(selectedEpic.badge) : "Product"}
            </span>
            <h2>{selectedEpic?.name ?? "No epic selected"}</h2>
            <p>
              {selectedEpic?.summary ??
                "Create an epic to start documenting Swivel Gaming frontend acceptance criteria."}
            </p>
          </div>

          <div className="overview-meta">
            <div className="overview-stat">
              <span>Owner</span>
              <strong>{selectedEpic?.owner ?? "Frontend"}</strong>
            </div>
            <div className="overview-stat">
              <span>Tasks</span>
              <strong>{selectedEpicTasks.length}</strong>
            </div>
            <div className="overview-stat">
              <span>Need merge</span>
              <strong>{selectedEpicTasks.filter((task) => !task.mergedToDevelop).length}</strong>
            </div>
            <div className="overview-stat">
              <span>Need FE check</span>
              <strong>{selectedEpicTasks.filter((task) => !task.frontendVerified).length}</strong>
            </div>
          </div>
        </section>

        {(busyLabel || errorMessage) && (
          <section className="feedback-row">
            {busyLabel ? <p className="status-banner">{busyLabel}…</p> : null}
            {errorMessage ? <p className="error-banner">{errorMessage}</p> : null}
          </section>
        )}

        <section className="workspace-grid">
          <div className="content-column">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="panel-kicker">Tasks</p>
                  <h2>{selectedEpic ? `${selectedEpic.name} tasks` : "Task directory"}</h2>
                </div>
                <span className="panel-meta">{visibleTasks.length} shown</span>
              </div>

              <div className="task-toolbar">
                <label className="search-field">
                  <span>Find a task</span>
                  <input
                    value={taskQuery}
                    onChange={(event) => setTaskQuery(event.target.value)}
                    placeholder="Search title, summary, or criteria"
                  />
                </label>

                <div className="filter-row" role="tablist" aria-label="Task filters">
                  {taskFilterOptions.map((filterOption) => (
                    <button
                      key={filterOption.value}
                      type="button"
                      className={`filter-pill ${taskFilter === filterOption.value ? "active" : ""}`}
                      onClick={() => setTaskFilter(filterOption.value)}
                    >
                      {filterOption.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="task-list">
                {visibleTasks.length ? (
                  visibleTasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      className={`task-card ${selectedTask?.id === task.id ? "active" : ""}`}
                      onClick={() => selectTask(task)}
                    >
                      <div className="row-between">
                        <h3>{task.title}</h3>
                        <span className="task-date">{formatDateLabel(task.updatedAt)}</span>
                      </div>
                      <p>{task.summary}</p>
                      <div className="chip-row">
                        <StateChip label="FE verified" complete={task.frontendVerified} />
                        <StateChip label="Merged" complete={task.mergedToDevelop} />
                      </div>
                    </button>
                  ))
                ) : selectedEpic ? (
                  <div className="empty-state">
                    No tasks match this search or filter. Clear the filters or create a new task.
                  </div>
                ) : (
                  <div className="empty-state">Create an epic to start adding tasks.</div>
                )}
              </div>
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="panel-kicker">Create</p>
                  <h2>New task</h2>
                </div>
              </div>

              <form className="form-stack" onSubmit={handleCreateTask}>
                <label className="field">
                  <span>Task title</span>
                  <input
                    value={taskForm.title}
                    onChange={(event) =>
                      setTaskForm((current) => ({ ...current, title: event.target.value }))
                    }
                    placeholder="System notifications content rules"
                  />
                </label>

                <label className="field">
                  <span>Epic</span>
                  <select
                    value={taskForm.epicId ?? ""}
                    onChange={(event) =>
                      setTaskForm((current) => ({
                        ...current,
                        epicId: Number(event.target.value),
                      }))
                    }
                  >
                    {epics.length ? (
                      epics.map((epic) => (
                        <option key={epic.id} value={epic.id}>
                          {epic.name}
                        </option>
                      ))
                    ) : (
                      <option value="">Create an epic first</option>
                    )}
                  </select>
                </label>

                <label className="field">
                  <span>Summary</span>
                  <textarea
                    value={taskForm.summary}
                    onChange={(event) =>
                      setTaskForm((current) => ({ ...current, summary: event.target.value }))
                    }
                    placeholder="Short note about what this task changes in the Swivel Gaming frontend."
                  />
                </label>

                <label className="field">
                  <span>Initial acceptance criteria</span>
                  <textarea
                    className="markdown-editor compact-editor"
                    value={taskForm.acceptanceCriteria}
                    onChange={(event) =>
                      setTaskForm((current) => ({
                        ...current,
                        acceptanceCriteria: event.target.value,
                      }))
                    }
                    placeholder="# Acceptance criteria"
                  />
                </label>

                <div className="checkbox-grid">
                  <label className="toggle-pill">
                    <input
                      type="checkbox"
                      checked={taskForm.frontendVerified}
                      onChange={(event) =>
                        setTaskForm((current) => ({
                          ...current,
                          frontendVerified: event.target.checked,
                        }))
                      }
                    />
                    FE verified
                  </label>
                  <label className="toggle-pill">
                    <input
                      type="checkbox"
                      checked={taskForm.mergedToDevelop}
                      onChange={(event) =>
                        setTaskForm((current) => ({
                          ...current,
                          mergedToDevelop: event.target.checked,
                        }))
                      }
                    />
                    Merged to develop
                  </label>
                </div>

                <button
                  className="primary-button"
                  type="submit"
                  disabled={!epics.length || Boolean(busyLabel)}
                >
                  Create task
                </button>
              </form>
            </section>
          </div>

          <div className="content-column">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="panel-kicker">Acceptance criteria</p>
                  <h2>{selectedTask?.title ?? "Select a task"}</h2>
                </div>
              </div>

              {selectedTask ? (
                <div className="detail-stack">
                  <div className="detail-header">
                    <div className="chip-row">
                      <span className={`badge ${selectedTask.epicBadge}`}>{selectedTask.epicName}</span>
                    </div>
                    <p className="helper-text">
                      Last updated {formatDateLabel(selectedTask.updatedAt)}.
                    </p>
                  </div>

                  <div className="status-panel">
                    <div className="status-actions">
                      <button
                        type="button"
                        className={`status-button ${selectedTask.frontendVerified ? "done" : "pending"}`}
                        onClick={() =>
                          void handleStatusChange({
                            frontendVerified: !selectedTask.frontendVerified,
                            mergedToDevelop: selectedTask.mergedToDevelop,
                          })
                        }
                        disabled={Boolean(busyLabel)}
                      >
                        {formatStateLabel(
                          selectedTask.frontendVerified,
                          "FE verified: yes",
                          "FE verified: no"
                        )}
                      </button>
                      <button
                        type="button"
                        className={`status-button ${selectedTask.mergedToDevelop ? "done" : "pending"}`}
                        onClick={() =>
                          void handleStatusChange({
                            frontendVerified: selectedTask.frontendVerified,
                            mergedToDevelop: !selectedTask.mergedToDevelop,
                          })
                        }
                        disabled={Boolean(busyLabel)}
                      >
                        {formatStateLabel(
                          selectedTask.mergedToDevelop,
                          "Merged to develop: yes",
                          "Merged to develop: no"
                        )}
                      </button>
                    </div>
                    <p className="helper-text">
                      Keep these flags updated so the team can see whether frontend verified the
                      task manually and whether the work already landed on develop.
                    </p>
                  </div>

                  <div className="markdown-shell">
                    <ReactMarkdown
                      rehypePlugins={[rehypeSanitize]}
                      remarkPlugins={[remarkGfm]}
                      components={{
                        li: MarkdownListItem,
                      }}
                    >
                      {selectedTask.acceptanceCriteria}
                    </ReactMarkdown>
                  </div>
                </div>
              ) : (
                <div className="empty-state">Select a task to inspect its acceptance criteria.</div>
              )}
            </section>

            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="panel-kicker">Edit</p>
                  <h2>Criteria markdown</h2>
                </div>
              </div>

              <form className="form-stack" onSubmit={handleSaveCriteria}>
                <label className="field">
                  <span>Markdown</span>
                  <textarea
                    className="markdown-editor"
                    value={criteriaDraft}
                    onChange={(event) => setCriteriaDraft(event.target.value)}
                    placeholder="# Acceptance criteria"
                    disabled={!selectedTask}
                  />
                </label>
                <p className="helper-text">
                  {selectedTask
                    ? "Supports headings, lists, checklists, and inline code. Search uses the saved markdown too, so tasks stay easy to find later."
                    : "Create or select a task first. You can write the first acceptance criteria directly in the New task form."}
                </p>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={!selectedTask || Boolean(busyLabel)}
                >
                  Save criteria
                </button>
              </form>
            </section>
          </div>
        </section>
      </main>
    </div>
  );
}
