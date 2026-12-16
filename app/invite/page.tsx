import RedeemForm from "./redeem-form";

export default async function RedeemInvitationPage({searchParams}:{searchParams:Promise<{code?:string;name?:string}>}) {
  const params=await searchParams;
  return <RedeemForm initialCode={params.code??""} initialName={params.name??""}/>;
}
