import { ClientToolPage, clientToolMetadata } from "@/components/client-tool-page";
import { ExtractPagesTool } from "@/components/simple-new-tools";
import { TOOL_CONTENT } from "@/lib/tool-content";
const c = TOOL_CONTENT["extract-pages"];
export const metadata = clientToolMetadata(c);
export default function Page() {
  return (
    <ClientToolPage c={c}>
      <ExtractPagesTool />
    </ClientToolPage>
  );
}
