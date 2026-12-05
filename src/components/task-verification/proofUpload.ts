import { supabase } from "@/integrations/supabase/client";

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/wav": "wav",
};

/** Uploads a proof file into the user's private folder and returns its storage path. */
export async function uploadProof(userId: string, taskId: string, file: Blob): Promise<string> {
  const type = (file.type || "").split(";")[0];
  const ext = EXT[type];
  if (!ext) throw new Error("This file type isn't supported");
  if (file.size > 8 * 1024 * 1024) throw new Error("File must be under 8MB");
  const path = `${userId}/${taskId}-${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("task-proofs").upload(path, file, { contentType: type, upsert: false });
  if (error) throw error;
  return path;
}

export async function callAIService<T>(action: string, data: Record<string, unknown>): Promise<T> {
  const { data: res, error } = await supabase.functions.invoke("ai-service", { body: { action, data } });
  if (error) {
    let msg = error.message;
    try { const body = await (error as any).context?.json?.(); if (body?.error) msg = body.error; } catch { /* keep message */ }
    throw new Error(msg);
  }
  if (!res?.success) throw new Error(res?.error || "Something went wrong");
  return res.data as T;
}
