// Any screen can open a checklist by its id.
import { makePageWindow } from "../pageWindow";

const checklistWindow = makePageWindow();

export const openChecklist = (id, notice = "") => checklistWindow.open({ id, notice });
export const closeChecklist = checklistWindow.close;
export const useOpenChecklist = checklistWindow.use;