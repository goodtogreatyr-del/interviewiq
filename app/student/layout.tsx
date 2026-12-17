import CopilotLauncher from "@/components/copilot-launcher";

export default function StudentLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <CopilotLauncher />
    </>
  );
}
