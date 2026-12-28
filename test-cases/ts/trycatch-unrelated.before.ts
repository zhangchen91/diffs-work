export async function onSubmit(form: FormValues) {
  try {
    await api.saveDraft(form);
  } catch (err) {
    logger.error(err);
    toast.error('Something went wrong');
  }
  router.push('/drafts');
}
