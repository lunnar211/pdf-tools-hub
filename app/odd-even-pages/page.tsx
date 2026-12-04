import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { OddEvenTool } from "@/components/sign-odd-even-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["odd-even-pages"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <OddEvenTool />
    </ClientToolPage>
  );
}
