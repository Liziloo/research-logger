import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Authorization: Bearer <API_SECRET_TOKEN> for external extension/API calls
 * when API_SECRET_TOKEN is configured in the server environment.
 */
export function verifyBearerToken(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const expectedToken = process.env.API_SECRET_TOKEN?.trim();
  if (!expectedToken) {
    next();
    return;
  }

  const header = req.header("authorization");
  if (!header) {
    res.status(401).json({ detail: "Missing Authorization header" });
    return;
  }

  const spaceIdx = header.indexOf(" ");
  if (spaceIdx === -1) {
    res.status(403).json({ detail: "Invalid token format" });
    return;
  }

  const scheme = header.slice(0, spaceIdx);
  const token = header.slice(spaceIdx + 1).trim();
  if (scheme.toLowerCase() !== "bearer" || !safeCompare(token, expectedToken)) {
    res.status(403).json({ detail: "Invalid token" });
    return;
  }

  next();
}
