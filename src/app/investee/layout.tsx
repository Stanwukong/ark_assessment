import { ClientLayout } from "@/components/client/layout";

export default function InvesteeLayout({ children }: LayoutProps<"/investee">) {
  return <ClientLayout role="investee">{children}</ClientLayout>;
}
