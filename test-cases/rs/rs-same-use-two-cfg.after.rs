#[cfg(not(feature = "a"))]
use crate::backend::Impl;
fn x() {}
#[cfg(feature = "a")]
use crate::backend::Impl;
