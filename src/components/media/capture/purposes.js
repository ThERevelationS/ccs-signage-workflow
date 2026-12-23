// What a set of photos is for, and the shots worth taking for it.
export const PURPOSES = [
  { value: "before", label: "Before", tag: "Before", role: "before", shots: ["The whole area, from far enough back to see all of it", "Straight on, where the sign goes", "The surface up close", "Anything already damaged"] },
  { value: "progress", label: "In progress", tag: "In Progress", role: "reference", shots: ["The work so far, from a few steps back", "Mounting or wiring before it gets covered", "Anything that differs from the drawing"] },
  { value: "finished", label: "Finished", tag: "After", role: "done", shots: ["The finished work, straight on", "The whole site, from the street", "Close up, showing the details", "Lit up, if it lights"] },
];
export const purposeOf = (value) => PURPOSES.find((purpose) => purpose.value === value);