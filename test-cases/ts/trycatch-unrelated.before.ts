async function notifyReviewers(form: FormValues) {
  try {
    await api.notify(form.reviewers);
  } catch (err) {
    logger.error(err);
    toast.error('Something went wrong');
  }
}

export async function onSubmit(form: FormValues) {
  await api.saveDraft(form);
  await notifyReviewers(form);
  router.push('/drafts');
}
