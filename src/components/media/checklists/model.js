export * from "@/lib/checklistModel";

// What counts besides the answers: photos on each item, and the tasks it added.
export const factsOf = (state) => ({
  photos: Object.fromEntries(Object.entries(state?.photos || {}).map(([item, photos]) => [item, photos.length])),
  tasks: state?.tasks || {},
});