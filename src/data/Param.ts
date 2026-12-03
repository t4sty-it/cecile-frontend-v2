import type { ParamUnit } from "@/lib/lang/units"

type Id = {id: string}
type ParentId = {parentId: string}

export type ValueSetter = {setValue: (v: number | string) => void}
export type ValueGetter = { getValue: () => number | string }

export type Param = ParamData & Id & ParentId

export interface ParamData {
  name: string
  value?: number | string | File
  type: 'input' | 'output' | 'param'
  dataType: 'number' | 'string' | 'signal' | 'file'
  options?: ParamOption[]
  dynamicOptions?: 'midi-input-device' | 'audio-input-device'
  min?: number
  max?: number
  // for numbers: the unit the node expects, which values written with a unit
  // (`40ms`, `C4`) are converted into; without one they are taken as written
  unit?: ParamUnit
  // a number as the user wrote it (`C4`, `40ms`), shown in its field instead
  // of the converted value
  written?: string
}

export function isParamData(obj: object): obj is ParamData {
  return hasKeyOfType<Param>(obj, 'name', 'string') &&
    hasKeyOfType<Param>(obj, 'type', 'string') &&
    hasKeyOfType<Param>(obj, 'dataType', 'string')
}

export interface NumberParamData extends ParamData {
  value: number,
  dataType: 'number'
}

export function isNumberParamData(obj: object): obj is NumberParamData {
  return isParamData(obj) &&
    obj.dataType == 'number' &&
    typeof obj.value == 'number'  
}

export interface StringParamData extends ParamData {
  value: string,
  dataType: 'string'
}

export function isStringParamData(obj: object): obj is StringParamData {
  return isParamData(obj) &&
    obj.dataType == 'string' &&
    typeof obj.value == 'string'
}

export interface FileParamData extends ParamData {
  value: File,
  dataType: 'file'
}

export function isFileParamData(obj: object): obj is FileParamData {
  return isParamData(obj) &&
    obj.dataType == 'file' &&
    obj.value instanceof File
}

export interface ParamOption {
  value: string | number,
  label: string
}

function hasKeyOfType<T>(obj: object, name: keyof T & string, type: string) {
  return Object.keys(obj).includes(name) &&
    typeof obj[name as keyof typeof obj] === type
}

export function isParam(p: object): p is Param {
  return (
    hasKeyOfType<Param>(p, 'id', 'string') &&
    hasKeyOfType<Param>(p, 'name', 'string') &&
    hasKeyOfType<Param>(p, 'type', 'string') &&
    hasKeyOfType<Param>(p, 'dataType', 'string') &&
    hasKeyOfType<Param>(p, 'parentId', 'string')
  )
}