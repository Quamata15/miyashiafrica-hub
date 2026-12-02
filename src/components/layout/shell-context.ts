// True inside the signed-in app console: the site header and footer step aside for its own navigation.
import { createContext, useContext } from "react";

export const ShellContext = createContext(false);
export const useInShell = () => useContext(ShellContext);
