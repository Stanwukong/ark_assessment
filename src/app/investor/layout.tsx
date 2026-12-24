import { ClientLayout } from "@/components/client/layout";

export default function InvestorLayout({ children }: LayoutProps<"/investor">) {
  return <ClientLayout role="investor">{children}</ClientLayout>;
}
