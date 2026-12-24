import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { hasPermission, type Permission, type WorkspaceRole } from "@taskly/shared";
import { prisma } from "../config/prisma.js";
import { AppError } from "../core/errors.js";
import { verifyAccessToken } from "../core/jwt.js";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      workspaceId?: string;
      workspaceRole?: WorkspaceRole;
    }
  }
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return next(AppError.unauthorized("Missing Bearer access token"));
  }
  const token = header.slice(7).trim();
  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, email: payload.email, name: payload.name };
    return next();
  } catch {
    return next(AppError.unauthorized("Access token expired or invalid"));
  }
}

export function validateBody<T>(schema: ZodSchema<T>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(
        AppError.badRequest("Validation failed", result.error.flatten().fieldErrors)
      );
    }
    req.body = result.data;
    return next();
  };
}

export async function requireWorkspaceMember(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const workspaceId = req.params.wid;
    if (!req.user) return next(AppError.unauthorized());
    if (!workspaceId) return next(AppError.badRequest("Missing workspace id"));

    const membership = await prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: { workspaceId, userId: req.user.id },
      },
    });
    if (!membership) {
      return next(AppError.forbidden("You are not a member of this workspace"));
    }
    req.workspaceId = workspaceId;
    req.workspaceRole = membership.role as WorkspaceRole;
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.workspaceRole) {
      return next(AppError.forbidden("Workspace role not resolved"));
    }
    if (!hasPermission(req.workspaceRole, permission)) {
      return next(
        AppError.forbidden(
          `Your role (${req.workspaceRole}) does not allow '${permission}'`
        )
      );
    }
    return next();
  };
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  // Handle known Prisma errors cleanly
  if (typeof err === "object" && err !== null && "code" in err) {
    const pErr = err as { code: string; meta?: unknown };
    if (pErr.code === "P2002") {
      return res.status(409).json({
        error: {
          code: "CONFLICT",
          message: "A record with this unique value already exists",
          details: pErr.meta,
        },
      });
    }
    if (pErr.code === "P2025") {
      return res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Requested record was not found",
        },
      });
    }
  }

  console.error("Unhandled API Error:", err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred",
    },
  });
}
