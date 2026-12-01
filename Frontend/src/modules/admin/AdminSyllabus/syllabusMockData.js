// Illustrative teaching material for the browser-local demo, not an official syllabus.
const courses = [
  ["MPC", "Regular", "Mathematics IA", ["Functions", "Trigonometry", "Vectors"]],
  ["MPC", "Regular", "Mathematics IB", ["Coordinates", "Straight Lines", "Circles"]],
  ["MPC", "Regular", "Physics", ["Physical World", "Units and Measurements", "Laws of Motion"]],
  ["MPC", "Regular", "Chemistry", ["Atomic Structure", "Chemical Bonding", "Thermodynamics"]],
  ["MPC", "JEE Foundation", "Physics", ["Motion in a Straight Line", "Motion in a Plane", "Work, Energy and Power"]],
  ["MPC", "JEE Foundation", "Mathematics IA", ["Functions", "Trigonometry", "Vectors"]],
  ["BiPC", "Regular", "Botany", ["Plant Diversity", "Morphology", "Plant Physiology"]],
  ["BiPC", "Regular", "Zoology", ["Animal Diversity", "Cell Biology", "Human Physiology"]],
  ["BiPC", "NEET Foundation", "Chemistry", ["Atomic Structure", "Chemical Bonding", "States of Matter"]],
  ["BiPC", "NEET Foundation", "Botany", ["Plant Diversity", "Cell Biology", "Plant Physiology"]],
  ["CEC", "CA Foundation", "Commerce", ["Business Organisation", "Trade", "Banking"]],
  ["CEC", "CA Foundation", "Economics", ["Introduction to Economics", "Demand", "Production"]],
  ["CEC", "Regular", "Civics", ["Political Theory", "Constitution", "Citizenship"]],
  ["CEC", "Regular", "English", ["Reading", "Writing", "Grammar"]],
  ["MPC", "Regular", "Sanskrit", ["Prose", "Poetry", "Grammar"]],
];
const topicNames = {
  "Laws of Motion": ["Introduction to Force", "Newton's First Law", "Newton's Second Law", "Newton's Third Law", "Conservation of Momentum"],
  "Atomic Structure": ["Atomic Models", "Quantum Numbers", "Electronic Configuration"],
  "Chemical Bonding": ["Ionic Bonds", "Covalent Bonds", "Molecular Geometry"],
};
export const mockLevels = ["Intermediate 1st Year", "Intermediate 2nd Year"];
export const mockGroups = ["MPC", "BiPC", "CEC"];
export const mockPrograms = { MPC: ["Regular", "JEE Foundation"], BiPC: ["Regular", "NEET Foundation"], CEC: ["Regular", "CA Foundation"] };
export const mockSections = { "MPC|Regular": ["REG-1", "REG-2"], "MPC|JEE Foundation": ["JEE-1"], "BiPC|Regular": ["REG-1", "REG-2"], "BiPC|NEET Foundation": ["NEET-1"], "CEC|Regular": ["REG-1", "REG-2"], "CEC|CA Foundation": ["CA-1"] };
export const mockFaculty = { Physics: ["A. Rao", "S. Reddy"], Chemistry: ["K. Devi"], Botany: ["P. Lakshmi"], Zoology: ["M. Kumar"], "Mathematics IA": ["R. Sharma"], "Mathematics IB": ["R. Sharma"], Commerce: ["S. Prasad"], Economics: ["S. Prasad"], Civics: ["V. Rao"], English: ["N. Rani"], Sanskrit: ["N. Rani"] };
export const mockSubjects = (group, program) => [...new Set(courses.filter(([g, p]) => g === group && p === program).map((row) => row[2]))];
export const mockAssignedFaculty = (subject, section, group, program) => {
  const sections = mockSections[`${group}|${program}`] || [];
  const faculty = mockFaculty[subject] || [];
  const index = sections.indexOf(section);
  return index < 0 || !faculty.length ? [] : [faculty[index % faculty.length]];
};
export function initialDemoData() {
  const syllabi = courses.map(([group, program, subject, chapters], index) => ({
    id: `demo-syllabus-${index}`, level: index % 5 === 0 ? mockLevels[1] : mockLevels[0], group, program, subject,
    title: `${subject} Syllabus`, version: "2026–27", description: "Illustrative classroom syllabus for demonstration.", reference: "Intermediate reference text", status: index === 13 ? "Draft" : index === 14 ? "Inactive" : "Published", updated: "2026-11-27", pdf: null,
    chapters: chapters.map((name, n) => ({ id: `chapter-${index}-${n}`, name, description: "", periods: 6 + n * 2,
      topics: (topicNames[name] || ["Introduction", "Key concepts", "Applications"]).map((topic, t) => ({ id: `topic-${index}-${n}-${t}`, name: topic, description: "" })) })),
  }));
  const plans = syllabi.filter((row) => row.status === "Published").flatMap((row, i) => (mockSections[`${row.group}|${row.program}`] || []).flatMap((section, sectionIndex) => row.chapters.map((chapter, n) => ({
    id: `plan-${i}-${sectionIndex}-${n}`, syllabusId: row.id, chapterId: chapter.id, section, faculty: mockFaculty[row.subject][sectionIndex % mockFaculty[row.subject].length],
    start: `2026-0${n + 7}-01`, end: `2026-0${n + 7}-25`, periods: chapter.periods, remarks: "", completedTopicIds: chapter.topics.slice(0, (i + sectionIndex + n) % (chapter.topics.length + 1)).map((topic) => topic.id), chapterCompleted: false, actualPeriods: "", actualDate: "", teachingRemarks: "",
  }))));
  return { version: 1, syllabi, plans };
}
