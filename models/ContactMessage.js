import mongoose from "mongoose";
import { withLocalFallback } from "../lib/localDb";

const contactMessageSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    subject: {
      type: String,
      default: "VidSplit inquiry",
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ["new", "read", "resolved"],
      default: "new",
    },
  },
  { timestamps: true }
);

const ContactMessageModel =
  mongoose.models.ContactMessage ||
  mongoose.model("ContactMessage", contactMessageSchema);

export default withLocalFallback(ContactMessageModel, {
  collection: "contactmessages",
  applyDefaults: (doc) => ({
    ...doc,
    email: typeof doc.email === "string" ? doc.email.trim().toLowerCase() : doc.email,
    subject: doc.subject || "VidSplit inquiry",
    status: doc.status || "new",
  }),
});
