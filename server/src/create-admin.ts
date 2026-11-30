import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../../.env") });

const config = z.object({
  MONGODB_URI: z.string().min(1),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email(),
  BOOTSTRAP_ADMIN_NAME: z.string().min(2),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(10),
}).safeParse(process.env);

if (!config.success) {
  console.error("Set MONGODB_URI and valid BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME, and BOOTSTRAP_ADMIN_PASSWORD values in the repository-root .env.");
  process.exitCode = 1;
} else {
  const UserSchema = new mongoose.Schema({
    name: { type:String, required:true },
    email: { type:String, required:true, unique:true, lowercase:true, trim:true },
    passwordHash: { type:String, required:true },
    role: { type:String, enum:["student","teacher","admin"], required:true },
    status: { type:String, enum:["active","inactive"], default:"active" },
    avatar: { type:String, default:"" },
  }, { timestamps:true });
  const UserModel = mongoose.models.User ?? mongoose.model("User", UserSchema);

  try {
    await mongoose.connect(config.data.MONGODB_URI);
    if (await UserModel.exists({ role:"admin" })) {
      throw new Error("An administrator already exists. Bootstrap is only allowed before the first admin is created.");
    }

    const name = config.data.BOOTSTRAP_ADMIN_NAME.trim();
    const email = config.data.BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    await UserModel.create({
      name,
      email,
      passwordHash:await bcrypt.hash(config.data.BOOTSTRAP_ADMIN_PASSWORD, 12),
      role:"admin",
      avatar:name.split(/\s+/).map((part)=>part[0]).join("").slice(0,2).toUpperCase(),
    });
    console.log(`Created the initial administrator account for ${email}. Remove BOOTSTRAP_ADMIN_PASSWORD from .env.`);
  } catch (error) {
    console.error("Could not create the initial administrator:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
