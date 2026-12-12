struct Cache {
    size: usize,
}

impl Cache {
    fn add(&mut self) {
        self.size += 1;
    }
    fn len(&self) -> usize {
        self.size
    }
}
