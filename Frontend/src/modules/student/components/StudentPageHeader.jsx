import { createElement } from "react";
import { useLocation } from "react-router-dom";
import { studentMenuGroups } from "../layout/StudentSidebar.jsx";

export default function StudentPageHeader({ title, subtitle, action, icon: iconOverride }) {
  const { pathname } = useLocation();
  const module = pathname.replace(/^\/student-dashboard\/?/, "").split("/")[0];
  const menuEntry = studentMenuGroups.flatMap(([, links]) => links).find(([, path]) => path === module);
  const icon = iconOverride || menuEntry?.[2];

  return <header className="sp-page-header">
    <div className="sp-page-heading">
      {icon ? typeof icon === "string"
        ? <img className="sp-page-heading-icon" src={icon} alt="" aria-hidden="true"/>
        : <span className="sp-page-heading-icon sp-page-heading-icon-vector" aria-hidden="true">{createElement(icon, { size: 24, strokeWidth: 2.1 })}</span>
        : null}
      <div><h1>{title}</h1>{subtitle ? <p>{subtitle}</p> : null}</div>
    </div>
    {action}
  </header>;
}
