// AI and document reading for staff. The server checks who is asking before any
// credits are spent.
import { base44 } from "@/api/base44Client";
import { getSessionToken } from "@/components/auth/EmailGate";

const run = (tool) => async (params) => {
  try {
    const response = await base44.functions.invoke("staffAi", { tool, params, session_token: getSessionToken() });
    return (response?.data ?? response).result;
  } catch (error) {
    if (error?.response?.data?.error) error.message = error.response.data.error;
    throw error;
  }
};

export const askAi = run("ask");
export const readUploadedFile = run("read_file");
export const transcribeAudio = run("transcribe");
export const drawPicture = run("draw");