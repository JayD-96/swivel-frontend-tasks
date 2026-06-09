import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import path from "node:path";
import {
  createEpic,
  createTask,
  getDatabasePath,
  listEpics,
  updateTaskCriteria,
  updateTaskStatus,
} from "./repository.js";
import type {
  CreateEpicInput,
  CreateTaskInput,
  UpdateTaskCriteriaInput,
  UpdateTaskStatusInput,
} from "../shared/types.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);
const host = process.env.LISTEN_HOST ?? "0.0.0.0";

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    databasePath: getDatabasePath(),
  });
});

app.get("/api/bootstrap", (_request, response) => {
  response.json({ epics: listEpics() });
});

app.post("/api/epics", (request, response) => {
  const body = request.body as Partial<CreateEpicInput>;

  const createdEpic = createEpic({
    name: body.name ?? "",
    owner: body.owner ?? "",
    badge: (body.badge ?? "product") as CreateEpicInput["badge"],
    summary: body.summary ?? "",
  });

  response.status(201).json(createdEpic);
});

app.post("/api/tasks", (request, response) => {
  const body = request.body as Partial<CreateTaskInput>;

  const createdTask = createTask({
    epicId: Number(body.epicId),
    levelId: Number(body.levelId),
    title: body.title ?? "",
    summary: body.summary ?? "",
    acceptanceCriteria: body.acceptanceCriteria ?? "",
    frontendVerified: Boolean(body.frontendVerified),
    mergedToDevelop: Boolean(body.mergedToDevelop),
  });

  response.status(201).json(createdTask);
});

app.put("/api/tasks/:taskId/criteria", (request, response) => {
  const taskId = Number(request.params.taskId);
  const body = request.body as Partial<UpdateTaskCriteriaInput>;

  if (!Number.isFinite(taskId)) {
    response.status(400).json({ message: "Invalid task id." });
    return;
  }

  const updatedTask = updateTaskCriteria(taskId, {
    acceptanceCriteria: body.acceptanceCriteria ?? "",
  });

  response.json(updatedTask);
});

app.put("/api/tasks/:taskId/status", (request, response) => {
  const taskId = Number(request.params.taskId);
  const body = request.body as Partial<UpdateTaskStatusInput>;

  if (!Number.isFinite(taskId)) {
    response.status(400).json({ message: "Invalid task id." });
    return;
  }

  const updatedTask = updateTaskStatus(taskId, {
    frontendVerified: Boolean(body.frontendVerified),
    mergedToDevelop: Boolean(body.mergedToDevelop),
  });

  response.json(updatedTask);
});

if (process.env.NODE_ENV === "production") {
  const clientDirectory = path.resolve(process.cwd(), "dist/client");
  app.use(express.static(clientDirectory));

  app.get(/^(?!\/api).*/, (_request, response) => {
    response.sendFile(path.join(clientDirectory, "index.html"));
  });
}

app.use((error: Error, _request: Request, response: Response, _next: NextFunction) => {
  const status = error.message === "Task not found." ? 404 : 400;
  response.status(status).json({ message: error.message });
});

app.listen(port, host, () => {
  console.log(`Swivel Gaming acceptance criteria API listening on http://${host}:${port}`);
});
