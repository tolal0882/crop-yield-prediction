import { createContext, useContext, type ReactNode } from "react";

export const HeadingLevel = createContext<"h1" | "h2">("h1");

export function PageTitle({ children }: { children: ReactNode }) {
  const Heading = useContext(HeadingLevel);
  return <Heading>{children}</Heading>;
}
