"use client";
import { createContext, useContext } from "react";

/** Whether AI features are shown for the current business (off for demo businesses). */
const AIEnabled = createContext(true);
export const AIEnabledProvider = AIEnabled.Provider;
export const useAIEnabled = () => useContext(AIEnabled);
