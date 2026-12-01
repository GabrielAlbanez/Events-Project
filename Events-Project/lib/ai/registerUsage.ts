import prisma from "@/lib/prisma";
import { setAiUsageSink } from "@/lib/gemini/client";
import { aiUsageStore } from "./usage";

/** Import for its side effect in every entry point that calls the AI, so calls are counted. */
setAiUsageSink(aiUsageStore(prisma));
