import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  CreateEpicInput,
  CreateTaskInput,
  EpicBadge,
  EpicRecord,
  LevelRecord,
  TaskRecord,
  UpdateTaskCriteriaInput,
  UpdateTaskStatusInput,
} from "../shared/types.js";
import { defaultLevels, epicBadgeOptions } from "../shared/types.js";

const dataDirectory = path.resolve(process.cwd(), "data");
const databasePath = path.join(dataDirectory, "swivel-gaming-acceptance-criteria.sqlite");

type EpicRow = {
  id: number;
  slug: string;
  name: string;
  owner: string;
  badge: EpicBadge;
  summary: string;
  updated_at: string;
};

type LevelRow = {
  id: number;
  epic_id: number;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
};

type TaskRow = {
  id: number;
  level_id: number;
  title: string;
  summary: string;
  acceptance_criteria: string;
  frontend_verified: number;
  merged_to_develop: number;
  updated_at: string;
};

let database: DatabaseSync | null = null;
const shouldSeedSampleData = process.env.ENABLE_SAMPLE_DATA === "true";

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function ensureDatabase() {
  if (database) {
    return database;
  }

  fs.mkdirSync(dataDirectory, { recursive: true });

  database = new DatabaseSync(databasePath);
  database.exec("PRAGMA foreign_keys = ON;");
  database.exec(`
    CREATE TABLE IF NOT EXISTS epics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      owner TEXT NOT NULL,
      badge TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      epic_id INTEGER NOT NULL,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (epic_id) REFERENCES epics(id) ON DELETE CASCADE,
      UNIQUE (epic_id, slug)
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      acceptance_criteria TEXT NOT NULL,
      frontend_verified INTEGER NOT NULL DEFAULT 0,
      merged_to_develop INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (level_id) REFERENCES levels(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_levels_epic_id ON levels(epic_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_level_id ON tasks(level_id);
  `);

  if (shouldSeedSampleData) {
    seedDatabase(database);
  }

  return database;
}

function ensureEpicBadge(value: string): EpicBadge {
  if (!epicBadgeOptions.includes(value as EpicBadge)) {
    throw new Error("Invalid epic badge.");
  }

  return value as EpicBadge;
}

function resolveUniqueEpicSlug(baseValue: string) {
  const db = ensureDatabase();
  const baseSlug = slugify(baseValue) || "epic";
  const selectExisting = db.prepare("SELECT 1 FROM epics WHERE slug = ? LIMIT 1");

  let attempt = baseSlug;
  let suffix = 2;

  while (selectExisting.get(attempt)) {
    attempt = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return attempt;
}

function insertEpicWithDefaultLevels(input: CreateEpicInput) {
  const db = ensureDatabase();
  const epicSlug = resolveUniqueEpicSlug(input.name);
  const now = new Date().toISOString();

  db.exec("BEGIN");

  try {
    const epicResult = db
      .prepare(`
        INSERT INTO epics (slug, name, owner, badge, summary, created_at, updated_at)
        VALUES (:slug, :name, :owner, :badge, :summary, :createdAt, :updatedAt)
      `)
      .run({
        slug: epicSlug,
        name: input.name,
        owner: input.owner,
        badge: ensureEpicBadge(input.badge),
        summary: input.summary,
        createdAt: now,
        updatedAt: now,
      });

    const epicId = Number(epicResult.lastInsertRowid);
    const insertLevel = db.prepare(`
      INSERT INTO levels (epic_id, slug, name, description, sort_order, created_at, updated_at)
      VALUES (:epicId, :slug, :name, :description, :sortOrder, :createdAt, :updatedAt)
    `);

    defaultLevels.forEach((level, index) => {
      insertLevel.run({
        epicId,
        slug: level.slug,
        name: level.name,
        description: level.description,
        sortOrder: index + 1,
        createdAt: now,
        updatedAt: now,
      });
    });

    db.exec("COMMIT");

    return epicId;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function insertTask(input: {
  levelId: number;
  title: string;
  summary: string;
  acceptanceCriteria: string;
  frontendVerified: boolean;
  mergedToDevelop: boolean;
}) {
  const db = ensureDatabase();
  const now = new Date().toISOString();
  const result = db
    .prepare(`
      INSERT INTO tasks (
        level_id,
        title,
        summary,
        acceptance_criteria,
        frontend_verified,
        merged_to_develop,
        created_at,
        updated_at
      )
      VALUES (
        :levelId,
        :title,
        :summary,
        :acceptanceCriteria,
        :frontendVerified,
        :mergedToDevelop,
        :createdAt,
        :updatedAt
      )
    `)
    .run({
      levelId: input.levelId,
      title: input.title,
      summary: input.summary,
      acceptanceCriteria: input.acceptanceCriteria,
      frontendVerified: input.frontendVerified ? 1 : 0,
      mergedToDevelop: input.mergedToDevelop ? 1 : 0,
      createdAt: now,
      updatedAt: now,
    });

  return Number(result.lastInsertRowid);
}

function seedDatabase(db: DatabaseSync) {
  const existingCountRow = db.prepare("SELECT COUNT(*) as count FROM epics").get() as { count: number };

  if (existingCountRow.count > 0) {
    return;
  }

  const lobbyEpicId = insertEpicWithDefaultLevels({
    name: "Swivel Gaming Lobby Refresh",
    owner: "Casino Frontend",
    badge: "product",
    summary:
      "Centralize acceptance criteria for the casino lobby refresh so grid behavior, hero messaging, and recovery states stay visible after release.",
  });

  const rewardsEpicId = insertEpicWithDefaultLevels({
    name: "Swivel Gaming Rewards Drawer",
    owner: "Growth Frontend",
    badge: "quality",
    summary:
      "Track rewards drawer work from first implementation to final polish with clear frontend verification and develop merge status.",
  });

  const foundationLevelId = (
    db
      .prepare("SELECT id FROM levels WHERE epic_id = ? AND slug = ?")
      .get(lobbyEpicId, "foundation") as { id: number }
  ).id;
  const qaLevelId = (
    db
      .prepare("SELECT id FROM levels WHERE epic_id = ? AND slug = ?")
      .get(lobbyEpicId, "ready-for-qa") as { id: number }
  ).id;
  const polishLevelId = (
    db
      .prepare("SELECT id FROM levels WHERE epic_id = ? AND slug = ?")
      .get(rewardsEpicId, "polish") as { id: number }
  ).id;

  insertTask({
    levelId: foundationLevelId,
    title: "Featured lobby tiles",
    summary: "Render featured game tiles with loading, empty, and image-fallback states.",
    frontendVerified: true,
    mergedToDevelop: false,
    acceptanceCriteria: `# Featured lobby tiles

## Required
- [x] Featured tiles render with game image, title, and CTA.
- [x] Loading skeletons match the final card footprint.
- [ ] Empty state explains why no featured games are available.

## Error and recovery
- If an image fails, show the brand placeholder instead of broken media.
- If the API fails, keep the rest of the lobby usable and show a retry action.

## Accessibility
- Cards remain fully keyboard reachable.
- CTA labels include the game title in the accessible name.`,
  });

  insertTask({
    levelId: qaLevelId,
    title: "Provider filter persistence",
    summary: "Keep selected provider filters stable while users move between lobby sections.",
    frontendVerified: false,
    mergedToDevelop: true,
    acceptanceCriteria: `# Provider filter persistence

## Functional criteria
- [x] Selected provider filter stays active when users switch between featured and all-games views.
- [x] Clearing filters restores the default lobby ordering.
- [ ] Filter analytics fires once per confirmed filter change.

## QA notes
- Desktop and mobile drawer variants return the same filtered result set.
- Refreshing the page preserves filters only when product explicitly enables URL state.`,
  });

  insertTask({
    levelId: polishLevelId,
    title: "Rewards claim confirmation",
    summary: "Clarify post-claim messaging so players understand whether the reward is already active.",
    frontendVerified: false,
    mergedToDevelop: false,
    acceptanceCriteria: `# Rewards claim confirmation

## Required
- [x] Success state includes the claimed reward name.
- [x] Already-claimed state explains why the CTA is disabled.

## Checklist
- [ ] Confirmation motion stays under 250ms.
- [ ] Mobile layout keeps the primary message above the fold.

## Copy
- Avoid generic "something went wrong" messages when the backend returns a known reward state.`,
  });
}

function mapTask(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    acceptanceCriteria: row.acceptance_criteria,
    frontendVerified: Boolean(row.frontend_verified),
    mergedToDevelop: Boolean(row.merged_to_develop),
    updatedAt: row.updated_at,
  };
}

export function listEpics(): EpicRecord[] {
  const db = ensureDatabase();
  const epicRows = db.prepare("SELECT id, slug, name, owner, badge, summary, updated_at FROM epics ORDER BY updated_at DESC, id DESC").all() as EpicRow[];
  const levelRows = db
    .prepare(
      "SELECT id, epic_id, slug, name, description, sort_order FROM levels ORDER BY epic_id ASC, sort_order ASC, id ASC"
    )
    .all() as LevelRow[];
  const taskRows = db
    .prepare(
      "SELECT id, level_id, title, summary, acceptance_criteria, frontend_verified, merged_to_develop, updated_at FROM tasks ORDER BY updated_at DESC, id DESC"
    )
    .all() as TaskRow[];

  const tasksByLevel = new Map<number, TaskRecord[]>();
  taskRows.forEach((row) => {
    const list = tasksByLevel.get(row.level_id) ?? [];
    list.push(mapTask(row));
    tasksByLevel.set(row.level_id, list);
  });

  const levelsByEpic = new Map<number, LevelRecord[]>();
  levelRows.forEach((row) => {
    const list = levelsByEpic.get(row.epic_id) ?? [];
    list.push({
      id: row.id,
      epicId: row.epic_id,
      slug: row.slug,
      name: row.name,
      description: row.description,
      sortOrder: row.sort_order,
      tasks: tasksByLevel.get(row.id) ?? [],
    });
    levelsByEpic.set(row.epic_id, list);
  });

  return epicRows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    owner: row.owner,
    badge: row.badge,
    summary: row.summary,
    updatedAt: row.updated_at,
    levels: levelsByEpic.get(row.id) ?? [],
  }));
}

export function createEpic(input: CreateEpicInput) {
  if (!input.name.trim() || !input.owner.trim() || !input.summary.trim()) {
    throw new Error("Epic name, owner, and summary are required.");
  }

  const epicId = insertEpicWithDefaultLevels({
    name: input.name.trim(),
    owner: input.owner.trim(),
    badge: ensureEpicBadge(input.badge),
    summary: input.summary.trim(),
  });

  const createdEpic = listEpics().find((epic) => epic.id === epicId);

  if (!createdEpic) {
    throw new Error("Unable to load the created epic.");
  }

  return createdEpic;
}

export function createTask(input: CreateTaskInput) {
  const db = ensureDatabase();

  if (!input.title.trim() || !input.summary.trim()) {
    throw new Error("Task title and summary are required.");
  }

  const levelRow = db
    .prepare(
      `
        SELECT levels.id, levels.epic_id
        FROM levels
        WHERE levels.id = :levelId
      `
    )
    .get({ levelId: input.levelId }) as { epic_id: number; id: number } | undefined;

  if (!levelRow || levelRow.epic_id !== input.epicId) {
    throw new Error("Selected level does not belong to the selected epic.");
  }

  const taskId = insertTask({
    levelId: input.levelId,
    title: input.title.trim(),
    summary: input.summary.trim(),
    acceptanceCriteria:
      input.acceptanceCriteria.trim() ||
      `# ${input.title.trim()}\n\n## Required\n- [ ] Add acceptance criteria here.`,
    frontendVerified: input.frontendVerified,
    mergedToDevelop: input.mergedToDevelop,
  });

  const createdTask = db
    .prepare(
      `
        SELECT id, level_id, title, summary, acceptance_criteria, frontend_verified, merged_to_develop, updated_at
        FROM tasks
        WHERE id = :taskId
      `
    )
    .get({ taskId }) as TaskRow | undefined;

  if (!createdTask) {
    throw new Error("Unable to load the created task.");
  }

  db.prepare("UPDATE epics SET updated_at = :updatedAt WHERE id = :epicId").run({
    updatedAt: new Date().toISOString(),
    epicId: input.epicId,
  });

  return mapTask(createdTask);
}

export function updateTaskCriteria(taskId: number, input: UpdateTaskCriteriaInput) {
  const db = ensureDatabase();

  if (!input.acceptanceCriteria.trim()) {
    throw new Error("Acceptance criteria cannot be empty.");
  }

  const now = new Date().toISOString();
  const result = db
    .prepare(
      `
        UPDATE tasks
        SET acceptance_criteria = :acceptanceCriteria,
            updated_at = :updatedAt
        WHERE id = :taskId
      `
    )
    .run({
      taskId,
      acceptanceCriteria: input.acceptanceCriteria.trim(),
      updatedAt: now,
    });

  if (result.changes === 0) {
    throw new Error("Task not found.");
  }

  return getTaskById(taskId);
}

export function updateTaskStatus(taskId: number, input: UpdateTaskStatusInput) {
  const db = ensureDatabase();
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `
        UPDATE tasks
        SET frontend_verified = :frontendVerified,
            merged_to_develop = :mergedToDevelop,
            updated_at = :updatedAt
        WHERE id = :taskId
      `
    )
    .run({
      taskId,
      frontendVerified: input.frontendVerified ? 1 : 0,
      mergedToDevelop: input.mergedToDevelop ? 1 : 0,
      updatedAt: now,
    });

  if (result.changes === 0) {
    throw new Error("Task not found.");
  }

  return getTaskById(taskId);
}

function getTaskById(taskId: number) {
  const db = ensureDatabase();
  const taskRow = db
    .prepare(
      `
        SELECT id, level_id, title, summary, acceptance_criteria, frontend_verified, merged_to_develop, updated_at
        FROM tasks
        WHERE id = :taskId
      `
    )
    .get({ taskId }) as TaskRow | undefined;

  if (!taskRow) {
    throw new Error("Task not found.");
  }

  return mapTask(taskRow);
}

export function getDatabasePath() {
  ensureDatabase();
  return databasePath;
}
