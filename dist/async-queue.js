export class AsyncQueue {
    values = [];
    readers = [];
    ended = false;
    failure;
    push(value) {
        if (this.ended)
            return;
        const reader = this.readers.shift();
        if (reader)
            reader.resolve({ value, done: false });
        else
            this.values.push(value);
    }
    close() {
        if (this.ended)
            return;
        this.ended = true;
        while (this.readers.length > 0) {
            this.readers.shift().resolve({ value: undefined, done: true });
        }
    }
    fail(error) {
        if (this.ended)
            return;
        this.failure = error;
        this.ended = true;
        while (this.readers.length > 0) {
            this.readers.shift().reject(error);
        }
    }
    async next() {
        const value = this.values.shift();
        if (value !== undefined)
            return { value, done: false };
        if (this.ended) {
            if (this.failure !== undefined)
                throw this.failure;
            return { value: undefined, done: true };
        }
        return await new Promise((resolve, reject) => {
            this.readers.push({ resolve, reject });
        });
    }
    [Symbol.asyncIterator]() {
        return { next: () => this.next() };
    }
}
