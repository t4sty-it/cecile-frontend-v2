import { createContext, ReactNode, useContext } from "react"

export const makeStore = <T,>(builder: () => T) => {

  const context = createContext<T | null>(null)

  const provider = ({children}: {children: ReactNode}) => {

    const value = builder()

    return (
      <context.Provider value={value}>{children}</context.Provider>
    )
  }

  const use = () => {
    const c = useContext(context)
    if (c == null) {
      throw new Error('Context not initialized: render inside its provider')
    }

    return c
  }

  return {provider, use}
}
