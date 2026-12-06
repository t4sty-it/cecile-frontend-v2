import { cssClasses } from '@/utils/cssClasses'
import './AppParam.scss'
import { EventHandler, FormEventHandler, MouseEventHandler, SyntheticEvent, useState } from "react"

export default function AppParam({
  name,
  value,
  type,
  dataType,
  showInput = false,
  connectable = true,
  options,
  onMouseUp,
  onMouseDown,
  onChange,
}: {
  name?: string,
  value?: string,
  dataType?: 'number' | 'string' | 'signal' | 'file',
  showInput?: boolean,
  connectable?: boolean,
  options?: {label: string, value: string|number}[]
  onMouseUp?: MouseEventHandler,
  onMouseDown?: MouseEventHandler,
  // false rejects the value: the field is marked invalid until edited
  onChange?: (value: string | File) => boolean | void,
  type?: 'input' | 'output'
}) {

  const [invalid, setInvalid] = useState(false)

  const className = cssClasses(
    'app-param',
    `app-param--${type}`
  )

  const onInputChange: FormEventHandler = e => {
    e.preventDefault()
    e.stopPropagation()
    const text = ((e.target as HTMLFormElement).elements.namedItem('input') as HTMLInputElement).value
    setInvalid(onChange?.(text) === false)
  }

  const onSelectChange: FormEventHandler = e => {
    e.preventDefault()
    e.stopPropagation()
    onChange && onChange((e.target as HTMLSelectElement).value)
  }

  const onFileChange: FormEventHandler = e => {
    e.preventDefault()
    e.stopPropagation()
    const file = (e.target as HTMLInputElement).files?.[0]
    if (file) onChange && onChange(file)
  }

  const noop: EventHandler<SyntheticEvent> = e => {
    e.stopPropagation()
  } 

  return ( 
    <div className={className}>

      {connectable &&
        <ParamConnector type={type} onMouseDown={onMouseDown} onMouseUp={onMouseUp} />
      }
      
      <div className="app-param__name">{name}</div>
      
      {showInput &&
        <div className="app-param__input">
          {dataType == 'file'
            ? <input type='file' accept='audio/*' onChange={onFileChange} onMouseDown={noop}/>
            : options
              ? (
                <select value={value} onChange={onSelectChange} onMouseDown={noop}>
                  {options.map(option =>
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  )}
                </select>
              )
              : (
                <form onSubmit={onInputChange}>
                  <input
                    defaultValue={value}
                    name='input'
                    aria-invalid={invalid}
                    onChange={() => setInvalid(false)}
                  />
                </form>
              )
          }
        </div>
      }
    </div>
  )
}

// the dot wires are dragged from (outputs) and dropped on (inputs), on the node's edge
export function ParamConnector({
  type,
  onMouseDown,
  onMouseUp,
}: {
  type?: 'input' | 'output',
  onMouseDown?: MouseEventHandler,
  onMouseUp?: MouseEventHandler,
}) {
  const mouseDown: MouseEventHandler = e => {
    e.preventDefault()
    e.stopPropagation()
    onMouseDown && onMouseDown(e)
  }

  const mouseUp: MouseEventHandler = e => {
    e.preventDefault()
    e.stopPropagation()
    onMouseUp && onMouseUp(e)
  }

  return (
    <div className={cssClasses('app-param__connector', type && `app-param__connector--${type}`)}
      onMouseDownCapture={mouseDown}
      onMouseUpCapture={mouseUp}
    >
      <div className="app-param__connector-target"></div>
    </div>
  )
}
