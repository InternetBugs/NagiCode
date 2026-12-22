import appIconUrl from "../../../../assets/prod/t3-black-web-icon-192x192.png";

export function T3AppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
