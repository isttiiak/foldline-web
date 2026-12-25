"use client";

import { createContext, useContext } from "react";

const ReaderContext = createContext<string | null>(null);

/** Names the signed-in reader, so progress kept on this device is tied to them. */
export function ReaderProvider({
  userId,
  children,
}: {
  userId: string;
  children: React.ReactNode;
}) {
  return (
    <ReaderContext.Provider value={userId}>{children}</ReaderContext.Provider>
  );
}

/** The signed-in reader's id. Only for use inside the app shell. */
export function useReaderId(): string {
  const userId = useContext(ReaderContext);
  if (!userId) throw new Error("useReaderId needs a ReaderProvider");
  return userId;
}
