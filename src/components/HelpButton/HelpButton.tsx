import { Link } from "react-router-dom"
import { HelpIcon } from "@/components/icons"
import './HelpButton.scss'

export default function HelpButton() {
  return (
    <Link className="help-button" to="/graph/docs" title="Help">
      <HelpIcon size={24} />
    </Link>
  )
}
