// Keep choices outside the frequently redrawn device surface. No title or
// message is interpreted as markup, even if it contains a device label.
export async function confirmChange(root:HTMLElement,title:string,detail:string,accept:string){
  return await promptChoice(root,title,detail,accept)==='confirm'
}
export function promptChoice(root:HTMLElement,title:string,detail:string,accept:string,deny?:string):Promise<string>{
  if(root.querySelector('dialog[open]'))return Promise.resolve('cancel')
  const dialog=document.createElement('dialog')
  dialog.className='kerisConfirm'
  dialog.setAttribute('aria-labelledby','confirmationTitle')
  dialog.setAttribute('aria-describedby','confirmationDetail')
  const form=document.createElement('form')
  form.method='dialog'
  const heading=document.createElement('h2')
  heading.id='confirmationTitle'
  heading.textContent=title
  const text=document.createElement('p')
  text.id='confirmationDetail'
  text.textContent=detail
  const actions=document.createElement('div')
  const choices=[['cancel','取消']]
  if(deny)choices.push(['deny',deny])
  choices.push(['confirm',accept])
  for(const [value,label] of choices){
    const button=document.createElement('button')
    button.value=value
    button.textContent=label
    button.autofocus=value==='cancel'
    actions.append(button)
  }
  form.append(heading,text,actions)
  dialog.append(form)
  root.append(dialog)
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      dialog.remove()
      resolve(dialog.returnValue||'cancel')
    },{once:true})
    dialog.showModal()
  })
}
