// What may stay in Latin letters in the Russian game: names of computer keys, and a few other names.
const keys = /\b(?:Shift\+Tab|Shift\+S|Tab|Enter|Esc \/ M|Esc|R \/ S|O \/ L|A W S E D F T G Y H U J K(?: O L)?)\b|(?<=где )S(?= играет ноту)|Bluetooth/g
export const latinIn = (text: string) => text.replace(keys, '').match(/[A-Za-z]+[♯♭\d]*/g) ?? []
