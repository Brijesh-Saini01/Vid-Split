export const supportEmail =
  (process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@vidsplit.app").trim();

export const services = [
  {
    title: "Local Video Splitting",
    description: "Upload video files and prepare short clip generation with clean controls.",
    icon: "LV",
  },
  {
    title: "Path-Based Processing",
    description: "Save jobs that reference local paths for future backend processing.",
    icon: "FP",
  },
  {
    title: "YouTube Workflow",
    description: "Store YouTube split jobs and clip metadata for repeatable creator flows.",
    icon: "YT",
  },
  {
    title: "Clip History",
    description: "Fetch previous jobs, generated clip names, and stored output paths.",
    icon: "CH",
  },
];

export const features = [
  "MongoDB Atlas with Mongoose",
  "JWT authentication cookies",
  "User settings and default clip duration",
  "Contact message persistence",
  "Video job and clip history APIs",
  "Responsive Tailwind interface",
];
