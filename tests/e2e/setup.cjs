/** Connect advances when the first snapshot arrives. Keep running is offered only on Windows Chrome. */
async function finishSetup(page) {
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  const finish = page.getByRole('button', { name: 'Finish', exact: true });
  await skip.or(finish).waitFor();
  if (await skip.isVisible()) await skip.click();
  await finish.click();
  await page.getByRole('button', { name: 'Open DueBoard', exact: true }).click();
  await page.getByRole('tab', { name: 'To-do' }).waitFor();
}

module.exports = { finishSetup };
