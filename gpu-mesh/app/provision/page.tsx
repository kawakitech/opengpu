import type { ProviderId } from "@/lib/types"
import { ProvisionClient } from "./provision-client"

const VALID_PROVIDERS: ProviderId[] = [
  "colab",
  "kaggle",
  "lightning",
  "huggingface",
  "paperspace",
  "local",
]

export default async function ProvisionPage({
  searchParams,
}: {
  searchParams: Promise<{ provider?: string }>
}) {
  const params = await searchParams
  const initialProvider = VALID_PROVIDERS.includes(params.provider as ProviderId)
    ? (params.provider as ProviderId)
    : "colab"

  return <ProvisionClient initialProvider={initialProvider} />
}
