import CopilotLauncher from "@/components/copilot-launcher";

export default function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <CopilotLauncher />
    </>
  );
}
