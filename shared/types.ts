export const epicBadgeOptions = ["product", "delivery", "quality"] as const;

export type EpicBadge = (typeof epicBadgeOptions)[number];

export interface TaskRecord {
  id: number;
  title: string;
  summary: string;
  acceptanceCriteria: string;
  frontendVerified: boolean;
  mergedToDevelop: boolean;
  updatedAt: string;
}

export interface LevelRecord {
  id: number;
  epicId: number;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
  tasks: TaskRecord[];
}

export interface EpicRecord {
  id: number;
  slug: string;
  name: string;
  owner: string;
  badge: EpicBadge;
  summary: string;
  updatedAt: string;
  levels: LevelRecord[];
}

export interface BootstrapResponse {
  epics: EpicRecord[];
}

export interface CreateEpicInput {
  name: string;
  owner: string;
  badge: EpicBadge;
  summary: string;
}

export interface CreateTaskInput {
  epicId: number;
  levelId: number;
  title: string;
  summary: string;
  acceptanceCriteria: string;
  frontendVerified: boolean;
  mergedToDevelop: boolean;
}

export interface UpdateTaskCriteriaInput {
  acceptanceCriteria: string;
}

export interface UpdateTaskStatusInput {
  frontendVerified: boolean;
  mergedToDevelop: boolean;
}

export const defaultLevels = [
  {
    slug: "foundation",
    name: "Foundation",
    description: "Initial implementation, expected baseline behavior, and structural UI states.",
  },
  {
    slug: "ready-for-qa",
    name: "Ready for QA",
    description: "Edge states, instrumentation, and regression paths are ready for manual testing.",
  },
  {
    slug: "polish",
    name: "Polish",
    description: "Copy, motion, and confidence details are aligned before release.",
  },
] as const;
