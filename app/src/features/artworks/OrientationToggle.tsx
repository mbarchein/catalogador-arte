import { Toggle } from '../../components/ui'

/** False is «sin revisar», never «no tiene» (RF-228). */
export function orientationText(determined: boolean): string {
  return determined ? 'Determinada' : 'Sin revisar'
}

/** Whether it is known which side is up, which is what tells the height from the width. */
export function OrientationToggle({
  determined,
  onChange,
}: {
  determined: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <Toggle
      label="Orientación"
      help={orientationText(determined)}
      active={determined}
      onChange={onChange}
    />
  )
}
