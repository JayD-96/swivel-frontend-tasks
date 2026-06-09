import { useEffect, useState, type FormEvent } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import type {
  BootstrapResponse,
  CreateEpicInput,
  CreateTaskInput,
  EpicBadge,
  EpicRecord,
  LevelRecord,
  TaskRecord,
  UpdateTaskCriteriaInput,
  UpdateTaskStatusInput,
} from "../shared/types";
import { epicBadgeOptions } from "../shared/types";

type EpicFormState = CreateEpicInput;

type TaskFormState = {
  epicId: number | null;
  levelId: number | null;
  title: string;
  summary: string;
  frontendVerified: boolean;
  mergedToDevelop: boolean;
};

const emptyEpicForm: EpicFormState = {
  name: "",
  owner: "",
  badge: "product",
  summary: "",
};

const emptyTaskForm: TaskFormState = {
  epicId: null,
  levelId: null,
  title: "",
  summary: "",
  frontendVerified: false,
  mergedToDevelop: false,
};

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

export default function App() {
  const [epics, setEpics] = useState<EpicRecord[]>([]);
  const [selectedEpicId, setSelectedEpicId] = useState<number | null>(null);
  const [selectedLevelId, setSelectedLevelId] = useState<number | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [epicForm, setEpicForm] = useState<EpicFormState>(emptyEpicForm);
  const [taskForm, setTaskForm] = useState<TaskFormState>(emptyTaskForm);
  const [criteriaDraft, setCriteriaDraft] = useState(
    "# Acceptance criteria\n\n## Required\n- [ ] Add acceptance criteria here."
  );

  async function fetchBootstrap(preferred?: {
    epicId?: number | null;
    levelId?: number | null;
    taskId?: number | null;
  }) {
    const bootstrap = await request<BootstrapResponse>("/api/bootstrap");
    setEpics(bootstrap.epics);

    const nextEpic =
      bootstrap.epics.find((epic) => epic.id === preferred?.epicId) ??
      bootstrap.epics.find((epic) => epic.id === selectedEpicId) ??
      bootstrap.epics[0] ??
      null;
    const nextLevel =
      nextEpic?.levels.find((level) => level.id === preferred?.levelId) ??
      nextEpic?.levels.find((level) => level.id === selectedLevelId) ??
      nextEpic?.levels[0] ??
      null;
    const nextTask =
      nextLevel?.tasks.find((task) => task.id === preferred?.taskId) ??
      nextLevel?.tasks.find((task) => task.id === selectedTaskId) ??
      nextLevel?.tasks[0] ??
      null;

    setSelectedEpicId(nextEpic?.id ?? null);
    setSelectedLevelId(nextLevel?.id ?? null);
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

  const selectedEpic = epics.find((epic) => epic.id === selectedEpicId) ?? null;
  const selectedLevel = selectedEpic?.levels.find((level) => level.id === selectedLevelId) ?? null;
  const selectedTask = selectedLevel?.tasks.find((task) => task.id === selectedTaskId) ?? null;

  useEffect(() => {
    if (selectedTask) {
      setCriteriaDraft(selectedTask.acceptanceCriteria);
      return;
    }

    setCriteriaDraft("# Acceptance criteria\n\n## Required\n- [ ] Add acceptance criteria here.");
  }, [selectedTask]);

  useEffect(() => {
    setTaskForm((current) => ({
      ...current,
      epicId: selectedEpic?.id ?? current.epicId,
      levelId: selectedLevel?.id ?? current.levelId,
    }));
  }, [selectedEpic, selectedLevel]);

  const totalTasks = epics.reduce(
    (sum, epic) => sum + epic.levels.reduce((levelSum, level) => levelSum + level.tasks.length, 0),
    0
  );
  const mergedTasks = epics.reduce(
    (sum, epic) =>
      sum +
      epic.levels.reduce(
        (levelSum, level) => levelSum + level.tasks.filter((task) => task.mergedToDevelop).length,
        0
      ),
    0
  );

  function selectEpic(epic: EpicRecord) {
    setSelectedEpicId(epic.id);
    setSelectedLevelId(epic.levels[0]?.id ?? null);
    setSelectedTaskId(epic.levels[0]?.tasks[0]?.id ?? null);
  }

  function selectLevel(level: LevelRecord) {
    setSelectedLevelId(level.id);
    setSelectedTaskId(level.tasks[0]?.id ?? null);
  }

  function selectTask(task: TaskRecord) {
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
      await fetchBootstrap({ epicId: createdEpic.id, levelId: createdEpic.levels[0]?.id ?? null });
    });
  }

  async function handleCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!taskForm.epicId || !taskForm.levelId) {
      setErrorMessage("Choose an epic and level before creating a task.");
      return;
    }

    await runMutation("Creating task", async () => {
      const payload: CreateTaskInput = {
        epicId: taskForm.epicId!,
        levelId: taskForm.levelId!,
        title: taskForm.title,
        summary: taskForm.summary,
        frontendVerified: taskForm.frontendVerified,
        mergedToDevelop: taskForm.mergedToDevelop,
      };

      const createdTask = await request<TaskRecord>("/api/tasks", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setTaskForm({
        epicId: taskForm.epicId,
        levelId: taskForm.levelId,
        title: "",
        summary: "",
        frontendVerified: false,
        mergedToDevelop: false,
      });

      await fetchBootstrap({
        epicId: taskForm.epicId,
        levelId: taskForm.levelId,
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
        levelId: selectedLevelId,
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
        levelId: selectedLevelId,
        taskId: selectedTask.id,
      });
    });
  }

  const taskFormEpic =
    epics.find((epic) => epic.id === taskForm.epicId) ?? selectedEpic ?? epics[0] ?? null;

  if (initialLoading) {
    return (
      <main className="loading-screen">
        <div className="loading-card">
          <span className="eyebrow">Swivel Gaming</span>
          <h1>Loading acceptance criteria</h1>
          <p>Preparing epics, levels, tasks, and verification states.</p>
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
            One place for frontend to track epic acceptance criteria, manual FE verification, and
            whether work is already on develop.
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
            <strong>{mergedTasks}</strong>
            <span>Merged</span>
          </div>
          <div className="stat-card">
            <strong>{totalTasks - mergedTasks}</strong>
            <span>Pending merge</span>
          </div>
        </div>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Browse</p>
              <h2>Epics</h2>
            </div>
          </div>
          <div className="epic-list">
            {epics.map((epic) => (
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
                <p>{epic.owner}</p>
                <div className="meta-row">
                  <span>{epic.levels.length} levels</span>
                  <span>{epic.levels.reduce((sum, level) => sum + level.tasks.length, 0)} tasks</span>
                </div>
              </button>
            ))}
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
                placeholder="Swivel Gaming VIP hub"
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
                placeholder="Explain what this epic changes and why the acceptance criteria should live here."
              />
            </label>

            <button className="primary-button" type="submit" disabled={Boolean(busyLabel)}>
              Create epic
            </button>
          </form>
        </section>
      </aside>

      <main className="main">
        <section className="hero-grid">
          <article className="hero-card hero-primary">
            <span className={`badge ${selectedEpic?.badge ?? "product"}`}>
              {selectedEpic ? getBadgeLabel(selectedEpic.badge) : "Product"}
            </span>
            <h2>{selectedEpic?.name ?? "No epic selected"}</h2>
            <p>
              {selectedEpic?.summary ??
                "Create an epic to start organizing Swivel Gaming frontend acceptance criteria."}
            </p>
            <div className="hero-meta">
              <span>{selectedEpic?.owner ?? "Frontend"}</span>
              <span>{selectedEpic?.levels.length ?? 0} levels</span>
            </div>
          </article>

          <article className="hero-card hero-secondary">
            <span className="eyebrow">Workflow</span>
            <h3>Epic → Level → Task → Acceptance criteria</h3>
            <p>
              Each task also carries two release states: manual frontend verification and develop
              merge status, so your team can tell what is documented versus what is already shipped
              into the shared branch.
            </p>
            {busyLabel ? <p className="status-banner">{busyLabel}…</p> : null}
            {errorMessage ? <p className="error-banner">{errorMessage}</p> : null}
          </article>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <p className="panel-kicker">Levels</p>
              <h2>{selectedEpic ? `${selectedEpic.name} levels` : "Levels"}</h2>
            </div>
          </div>
          <div className="level-grid">
            {selectedEpic?.levels.map((level) => (
              <button
                key={level.id}
                type="button"
                className={`level-card ${selectedLevel?.id === level.id ? "active" : ""}`}
                onClick={() => selectLevel(level)}
              >
                <h3>{level.name}</h3>
                <p>{level.description}</p>
                <div className="meta-row">
                  <span>{level.tasks.length} tasks</span>
                  <span>Open level</span>
                </div>
              </button>
            )) ?? <div className="empty-state">Create an epic to generate its default levels.</div>}
          </div>
        </section>

        <section className="content-grid">
          <div className="content-column">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="panel-kicker">Tasks</p>
                  <h2>{selectedLevel ? `${selectedLevel.name} tasks` : "Tasks"}</h2>
                </div>
              </div>
              <div className="task-list">
                {selectedLevel?.tasks.length ? (
                  selectedLevel.tasks.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      className={`task-card ${selectedTask?.id === task.id ? "active" : ""}`}
                      onClick={() => selectTask(task)}
                    >
                      <div className="row-between">
                        <h3>{task.title}</h3>
                        <span className="mini-pill">Criteria</span>
                      </div>
                      <p>{task.summary}</p>
                      <div className="chip-row">
                        <StateChip label="FE verified" complete={task.frontendVerified} />
                        <StateChip label="Merged" complete={task.mergedToDevelop} />
                      </div>
                    </button>
                  ))
                ) : (
                  <div className="empty-state">No tasks yet for this level.</div>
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
                    placeholder="Gameplay CTA audit"
                  />
                </label>

                <div className="field-row">
                  <label className="field">
                    <span>Epic</span>
                    <select
                      value={taskForm.epicId ?? ""}
                      onChange={(event) => {
                        const nextEpicId = Number(event.target.value);
                        const nextEpic = epics.find((epic) => epic.id === nextEpicId) ?? null;
                        setTaskForm((current) => ({
                          ...current,
                          epicId: nextEpicId,
                          levelId: nextEpic?.levels[0]?.id ?? null,
                        }));
                      }}
                    >
                      {epics.map((epic) => (
                        <option key={epic.id} value={epic.id}>
                          {epic.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span>Level</span>
                    <select
                      value={taskForm.levelId ?? ""}
                      onChange={(event) =>
                        setTaskForm((current) => ({
                          ...current,
                          levelId: Number(event.target.value),
                        }))
                      }
                    >
                      {taskFormEpic?.levels.map((level) => (
                        <option key={level.id} value={level.id}>
                          {level.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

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

                <button className="primary-button" type="submit" disabled={Boolean(busyLabel)}>
                  Create task
                </button>
              </form>
            </section>
          </div>

          <div className="content-column">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <p className="panel-kicker">Detail</p>
                  <h2>{selectedTask?.title ?? "Acceptance criteria"}</h2>
                </div>
              </div>

              {selectedTask ? (
                <div className="detail-stack">
                  <div className="chip-row">
                    <span className={`badge ${selectedEpic?.badge ?? "product"}`}>
                      {selectedEpic?.name}
                    </span>
                    <span className="mini-pill">{selectedLevel?.name}</span>
                    <span className="mini-pill">{selectedTask.title}</span>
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
                      Use these states to track whether frontend manually verified the acceptance
                      criteria and whether the task is already on develop.
                    </p>
                  </div>

                  <div className="markdown-shell">
                    <ReactMarkdown rehypePlugins={[rehypeSanitize]} remarkPlugins={[remarkGfm]}>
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
                  <h2>Acceptance criteria</h2>
                </div>
              </div>

              <form className="form-stack" onSubmit={handleSaveCriteria}>
                <label className="field">
                  <span>Markdown</span>
                  <textarea
                    value={criteriaDraft}
                    onChange={(event) => setCriteriaDraft(event.target.value)}
                    placeholder="# Acceptance criteria"
                  />
                </label>
                <p className="helper-text">
                  Supports headings, bullets, and markdown checklists for Swivel Gaming frontend
                  acceptance criteria.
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
